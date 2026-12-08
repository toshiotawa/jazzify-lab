-- Coaching step-based progression, skip/partial/full clear states, slide parity, and endless per-block review queue.
-- Preserves existing scheduled_date-based unlock logic and all existing user progress.

-- ---------------------------------------------------------------------------
-- 1. Schema additions & safe constraint updates (backward-compatible)
-- ---------------------------------------------------------------------------

-- 1a. coaching_days: completion_status ('incomplete' | 'partial' | 'full') + expanded clear_source
alter table public.coaching_days
  add column if not exists completion_status text not null default 'incomplete';

do $$
declare
  v_con record;
begin
  for v_con in
    select c.conname
    from pg_catalog.pg_constraint c
    join pg_catalog.pg_class r on r.oid = c.conrelid
    join pg_catalog.pg_namespace n on n.oid = r.relnamespace
    where n.nspname = 'public'
      and r.relname = 'coaching_days'
      and c.contype = 'c'
      and pg_catalog.pg_get_constraintdef(c.oid) like '%clear_source%'
  loop
    execute format('alter table public.coaching_days drop constraint if exists %I', v_con.conname);
  end loop;
end;
$$;

alter table public.coaching_days
  add constraint coaching_days_clear_source_check
  check (clear_source is null or clear_source in ('play', 'partial', 'force', 'skip'));

alter table public.coaching_days
  drop constraint if exists coaching_days_completion_status_check;

alter table public.coaching_days
  add constraint coaching_days_completion_status_check
  check (completion_status in ('incomplete', 'partial', 'full'));

-- 1b. coaching_day_tasks: expanded clear_source ('play' | 'skip' | 'partial' | 'force')
do $$
declare
  v_con record;
begin
  for v_con in
    select c.conname
    from pg_catalog.pg_constraint c
    join pg_catalog.pg_class r on r.oid = c.conrelid
    join pg_catalog.pg_namespace n on n.oid = r.relnamespace
    where n.nspname = 'public'
      and r.relname = 'coaching_day_tasks'
      and c.contype = 'c'
      and pg_catalog.pg_get_constraintdef(c.oid) like '%clear_source%'
  loop
    execute format('alter table public.coaching_day_tasks drop constraint if exists %I', v_con.conname);
  end loop;
end;
$$;

alter table public.coaching_day_tasks
  add constraint coaching_day_tasks_clear_source_check
  check (clear_source is null or clear_source in ('play', 'skip', 'partial', 'force'));

-- 1c. coaching_slide_embedded_task_progress: clear_source ('play' | 'skip')
alter table public.coaching_slide_embedded_task_progress
  add column if not exists clear_source text not null default 'play';

alter table public.coaching_slide_embedded_task_progress
  drop constraint if exists coaching_slide_embedded_task_progress_clear_source_check;

alter table public.coaching_slide_embedded_task_progress
  add constraint coaching_slide_embedded_task_progress_clear_source_check
  check (clear_source in ('play', 'skip'));

-- 1d. coaching_user_slide_progress: completion_status ('incomplete' | 'partial' | 'full')
alter table public.coaching_user_slide_progress
  add column if not exists completion_status text not null default 'incomplete';

alter table public.coaching_user_slide_progress
  drop constraint if exists coaching_user_slide_progress_completion_status_check;

alter table public.coaching_user_slide_progress
  add constraint coaching_user_slide_progress_completion_status_check
  check (completion_status in ('incomplete', 'partial', 'full'));

-- Backfill existing progress rows without losing any progress
update public.coaching_user_slide_progress
set completion_status = case when is_cleared is true then 'full' else 'incomplete' end
where completion_status = 'incomplete'
  and is_cleared is true;

update public.coaching_days d
set completion_status = case
  when d.is_completed is not true then 'incomplete'
  when exists (
    select 1
    from public.coaching_day_tasks t
    where t.day_id = d.id
      and t.is_required is true
      and t.is_completed is true
      and t.clear_source in ('skip', 'partial', 'force')
  ) then 'partial'
  when d.clear_source in ('force', 'skip', 'partial')
    and not exists (
      select 1
      from public.coaching_day_tasks t
      where t.day_id = d.id
        and t.is_required is true
    ) then 'partial'
  else 'full'
end
where d.is_completed is true;

-- 1e. Persistent per-user, per-block review queue state
create table if not exists public.coaching_block_review_states (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  cycle_id uuid not null references public.coaching_cycles (id) on delete cascade,
  queue jsonb not null default '[]'::jsonb,
  current_index integer not null default 0 check (current_index >= 0),
  current_item_key text,
  known_item_keys jsonb not null default '[]'::jsonb,
  cycle_round integer not null default 1 check (cycle_round >= 1),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  unique (user_id, cycle_id)
);

create index if not exists coaching_block_review_states_user_cycle_idx
  on public.coaching_block_review_states (user_id, cycle_id);

alter table public.coaching_block_review_states enable row level security;

drop policy if exists coaching_block_review_states_owner_read on public.coaching_block_review_states;
create policy coaching_block_review_states_owner_read on public.coaching_block_review_states
  for select to authenticated using (
    user_id = (select auth.uid())
    or exists (
      select 1
      from public.profiles p
      where p.id = (select auth.uid())
        and p.is_admin is true
    )
  );

revoke all on public.coaching_block_review_states from public, anon, authenticated;
grant select on public.coaching_block_review_states to authenticated;
grant all on public.coaching_block_review_states to service_role;

-- ---------------------------------------------------------------------------
-- 2. Embedded task status helper (play vs skip distinction)
-- ---------------------------------------------------------------------------

drop function if exists public.coaching_slide_embedded_task_status(uuid, uuid, uuid);
create or replace function public.coaching_slide_embedded_task_status(
  p_user_id uuid,
  p_slide_id uuid,
  p_coaching_task_id uuid default null
)
returns table (
  total_count integer,
  completed_count integer,
  full_completed_count integer,
  skipped_count integer,
  required_count integer,
  is_satisfied boolean,
  is_fully_satisfied boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with slide_cfg as (
    select
      s.id,
      s.embedded_tasks_required_count,
      coalesce(s.blocks, '[]'::jsonb) as blocks
    from public.coaching_slides s
    where s.id = p_slide_id
  ),
  game_blocks as (
    select distinct nullif(btrim(elem ->> 'id'), '') as block_id
    from slide_cfg sc,
      lateral jsonb_array_elements(sc.blocks) as elem
    where elem ->> 'type' = 'game_task'
      and nullif(btrim(elem ->> 'id'), '') is not null
  ),
  done_rows as (
    select
      p.block_id,
      bool_or(p.clear_source = 'play') as is_full,
      bool_or(p.clear_source = 'skip') as has_skip
    from public.coaching_slide_embedded_task_progress p
    join game_blocks gb on gb.block_id = p.block_id
    where p.user_id = p_user_id
      and p.slide_id = p_slide_id
      and p.is_completed is true
      and (
        (p_coaching_task_id is null and p.coaching_task_id is null)
        or (p_coaching_task_id is not null and p.coaching_task_id = p_coaching_task_id)
      )
    group by p.block_id
  ),
  counts as (
    select
      (select count(*)::integer from game_blocks) as total_cnt,
      (select count(*)::integer from done_rows) as done_cnt,
      (select count(*)::integer from done_rows where is_full is true) as full_cnt,
      (select count(*)::integer from done_rows where is_full is not true and has_skip is true) as skip_cnt,
      (select sc.embedded_tasks_required_count from slide_cfg sc limit 1) as raw_req
  ),
  resolved as (
    select
      c.total_cnt,
      c.done_cnt,
      c.full_cnt,
      c.skip_cnt,
      case
        when c.total_cnt = 0 then 0
        when c.raw_req is null then c.total_cnt
        else least(c.raw_req, c.total_cnt)
      end as eff_req
    from counts c
  )
  select
    r.total_cnt as total_count,
    r.done_cnt as completed_count,
    r.full_cnt as full_completed_count,
    r.skip_cnt as skipped_count,
    r.eff_req as required_count,
    r.done_cnt >= r.eff_req as is_satisfied,
    r.full_cnt >= r.eff_req as is_fully_satisfied
  from resolved r;
$$;

-- ---------------------------------------------------------------------------
-- 3. Step & slide completion recalculation helpers (monotonic upgrade, no rollback)
-- ---------------------------------------------------------------------------

create or replace function public.coaching_refresh_day_completion(p_day_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day public.coaching_days%rowtype;
  v_required_total integer := 0;
  v_pending integer := 0;
  v_partial_or_skip integer := 0;
  v_next_status text;
  v_next_source text;
begin
  select d.* into v_day from public.coaching_days d where d.id = p_day_id;
  if v_day.id is null then
    return;
  end if;

  select
    count(*)::integer,
    count(*) filter (where t.is_completed is not true)::integer,
    count(*) filter (where t.is_completed is true and t.clear_source in ('skip', 'partial', 'force'))::integer
    into v_required_total, v_pending, v_partial_or_skip
  from public.coaching_day_tasks t
  where t.day_id = p_day_id
    and t.is_required is true;

  if v_pending > 0 then
    -- Never roll back an already completed step
    return;
  end if;

  if v_required_total = 0 then
    if v_day.clear_source in ('force', 'skip', 'partial') then
      v_next_status := 'partial';
      v_next_source := coalesce(v_day.clear_source, 'partial');
    else
      v_next_status := 'full';
      v_next_source := 'play';
    end if;
  elsif v_partial_or_skip > 0 then
    v_next_status := 'partial';
    v_next_source := 'partial';
  else
    v_next_status := 'full';
    v_next_source := 'play';
  end if;

  update public.coaching_days d
  set
    is_completed = true,
    completed_at = coalesce(d.completed_at, pg_catalog.now()),
    completion_status = v_next_status,
    clear_source = v_next_source,
    updated_at = pg_catalog.now()
  where d.id = p_day_id;
end;
$$;

create or replace function public.coaching_refresh_slide_completion(
  p_user_id uuid,
  p_slide_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_slide public.coaching_slides%rowtype;
  v_slide_progress public.coaching_user_slide_progress%rowtype;
  v_embedded_total integer := 0;
  v_embedded_done integer := 0;
  v_embedded_full integer := 0;
  v_embedded_skip integer := 0;
  v_embedded_req integer := 0;
  v_embedded_sat boolean := true;
  v_embedded_full_sat boolean := true;
  v_quiz_count integer := 0;
  v_questionnaire_count integer := 0;
  v_slide_quiz_ok boolean := true;
  v_slide_q_ok boolean := true;
  v_task record;
  v_task_quiz_ok boolean := true;
  v_task_q_ok boolean := true;
begin
  select s.* into v_slide from public.coaching_slides s where s.id = p_slide_id;
  if v_slide.id is null then
    return;
  end if;

  v_quiz_count := coalesce(jsonb_array_length(v_slide.quiz_questions), 0);
  v_questionnaire_count := coalesce(jsonb_array_length(v_slide.questionnaire_questions), 0);

  -- 1. Upgrade slide-level completion_status ('partial' -> 'full') when satisfied by full clears
  select pr.* into v_slide_progress
  from public.coaching_user_slide_progress pr
  where pr.user_id = p_user_id
    and pr.slide_id = p_slide_id;

  if v_slide_progress.id is not null
    and v_slide_progress.is_cleared is true
    and v_slide_progress.completion_status = 'partial' then
    select st.total_count, st.completed_count, st.full_completed_count, st.skipped_count, st.required_count, st.is_satisfied, st.is_fully_satisfied
      into v_embedded_total, v_embedded_done, v_embedded_full, v_embedded_skip, v_embedded_req, v_embedded_sat, v_embedded_full_sat
    from public.coaching_slide_embedded_task_status(p_user_id, p_slide_id, null) st;

    v_slide_quiz_ok := v_quiz_count = 0 or coalesce(v_slide_progress.attempt_count, 0) > 0;
    if v_questionnaire_count > 0 then
      select exists (
        select 1
        from public.coaching_questionnaire_responses r
        where r.user_id = p_user_id
          and r.slide_id = p_slide_id
      ) into v_slide_q_ok;
    else
      v_slide_q_ok := true;
    end if;

    if v_slide_quiz_ok and v_slide_q_ok and coalesce(v_embedded_full_sat, true) then
      update public.coaching_user_slide_progress
      set
        completion_status = 'full',
        updated_at = pg_catalog.now()
      where id = v_slide_progress.id;
      v_slide_progress.completion_status := 'full';
    end if;
  end if;

  -- 2. Upgrade completed partial/skipped slide day-tasks when their embedded game requirements are now fully satisfied
  --    or when the slide itself reached 'full' completion status.
  for v_task in
    select t.id, t.day_id, t.clear_source
    from public.coaching_day_tasks t
    where t.user_id = p_user_id
      and t.slide_id = p_slide_id
      and t.task_type = 'slide'
      and t.is_completed is true
      and t.clear_source in ('partial', 'skip', 'force')
  loop
    select st.total_count, st.completed_count, st.full_completed_count, st.skipped_count, st.required_count, st.is_satisfied, st.is_fully_satisfied
      into v_embedded_total, v_embedded_done, v_embedded_full, v_embedded_skip, v_embedded_req, v_embedded_sat, v_embedded_full_sat
    from public.coaching_slide_embedded_task_status(p_user_id, p_slide_id, v_task.id) st;

    -- If slide itself is fully cleared, upgrade completed partial/skipped tasks whose embedded requirement is satisfied
    if v_slide_progress.id is not null
      and v_slide_progress.is_cleared is true
      and v_slide_progress.completion_status = 'full' then
      -- For tasks with embedded games, also verify the task-scoped embedded games (or slide-level) are fully satisfied
      if coalesce(v_embedded_total, 0) = 0 or coalesce(v_embedded_full_sat, false) is true then
        update public.coaching_day_tasks
        set
          clear_source = 'play',
          updated_at = pg_catalog.now()
        where id = v_task.id;

        perform public.coaching_refresh_day_completion(v_task.day_id);
        continue;
      end if;
    end if;

    -- For a slide with embedded games, ensure full satisfaction; for skip/force without games, require explicit slide completion
    if v_task.clear_source in ('skip', 'force') and coalesce(v_embedded_total, 0) = 0 then
      continue;
    end if;

    if coalesce(v_embedded_full_sat, false) is not true then
      continue;
    end if;

    if v_quiz_count > 0 then
      select exists (
        select 1
        from public.coaching_slide_quiz_task_attempts a
        where a.user_id = p_user_id
          and a.slide_id = p_slide_id
          and a.coaching_task_id = v_task.id
      ) into v_task_quiz_ok;
    else
      v_task_quiz_ok := true;
    end if;

    if v_questionnaire_count > 0 then
      select exists (
        select 1
        from public.coaching_questionnaire_responses r
        where r.user_id = p_user_id
          and r.slide_id = p_slide_id
          and r.coaching_task_id = v_task.id
      ) into v_task_q_ok;
    else
      v_task_q_ok := true;
    end if;

    if v_task_quiz_ok and v_task_q_ok then
      update public.coaching_day_tasks
      set
        clear_source = 'play',
        updated_at = pg_catalog.now()
      where id = v_task.id;

      perform public.coaching_refresh_day_completion(v_task.day_id);
    end if;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Internal task completion (supports monotonic upgrade: skip/partial/force -> play)
-- ---------------------------------------------------------------------------

drop function if exists public.coaching_internal_complete_day_task(uuid, uuid, text, jsonb);
create or replace function public.coaching_internal_complete_day_task(
  p_user_id uuid,
  p_task_id uuid,
  p_rank text default 'good',
  p_metadata jsonb default '{}'::jsonb,
  p_clear_source text default 'play'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.coaching_day_tasks%rowtype;
  v_day_before boolean := false;
  v_day_after public.coaching_days%rowtype;
  v_note text;
  v_source text;
  v_should_upgrade boolean := false;
begin
  select t.*
    into v_task
  from public.coaching_day_tasks t
  where t.id = p_task_id;

  if v_task.id is null or v_task.user_id <> p_user_id then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  if not public.coaching_day_is_reachable(v_task.day_id, v_task.user_id) then
    raise exception 'day not yet available' using errcode = '22023';
  end if;

  select coalesce(d.is_completed, false)
    into v_day_before
  from public.coaching_days d
  where d.id = v_task.day_id;

  v_source := case when p_clear_source in ('play', 'partial', 'skip') then p_clear_source else 'play' end;
  v_note := btrim(coalesce(p_metadata ->> 'note', ''));

  if v_task.is_completed is not true then
    v_should_upgrade := true;
  elsif v_source = 'play' and v_task.clear_source in ('skip', 'partial', 'force') then
    v_should_upgrade := true;
  elsif v_source = 'partial' and v_task.clear_source in ('skip', 'force') then
    v_should_upgrade := true;
  end if;

  if v_should_upgrade then
    update public.coaching_day_tasks
    set
      is_completed = true,
      completed_at = coalesce(completed_at, pg_catalog.now()),
      clear_source = v_source,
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

  select d.* into v_day_after from public.coaching_days d where d.id = v_task.day_id;

  return jsonb_build_object(
    'ok', true,
    'task_id', p_task_id,
    'clear_source', v_source,
    'day_id', v_task.day_id,
    'day_is_completed', coalesce(v_day_after.is_completed, false),
    'day_completion_status', coalesce(v_day_after.completion_status, 'incomplete'),
    'day_just_completed', (not v_day_before and coalesce(v_day_after.is_completed, false))
  );
end;
$$;

-- Re-bind record_coaching_day_task_clear to 5-arg internal helper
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
  v_is_admin boolean := false;
  v_required_rank text;
  v_goal_set_uuid uuid;
begin
  if v_caller is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select coalesce(p.is_admin, false) into v_is_admin from public.profiles p where p.id = v_caller;

  if not v_is_admin and not public.caller_can_read_coaching() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select t.*
    into v_task
  from public.coaching_day_tasks t
  where t.id = p_task_id;

  if v_task.id is null then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  if v_task.user_id <> v_caller and not v_is_admin then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if v_task.task_type = 'slide' and not v_is_admin then
    raise exception 'slide task must be completed via slide flow' using errcode = '42501';
  end if;

  if not v_is_admin then
    if v_task.task_type = 'training_goal_set' then
      v_goal_set_uuid := public.coaching_try_parse_uuid(
        coalesce(nullif(btrim(coalesce(v_task.launch_config ->> 'goalSetId', '')), ''), v_task.target_ref_id)
      );
      if v_goal_set_uuid is not null
        and not public.training_goal_set_meets_requirements(v_task.user_id, v_goal_set_uuid) then
        return jsonb_build_object(
          'ok', false,
          'cleared', false,
          'reason', 'rank_not_met',
          'task_id', p_task_id
        );
      end if;
    else
      v_required_rank := public.coaching_resolve_required_rank(
        v_task.task_type,
        v_task.target_ref_id,
        v_task.launch_config,
        v_task.clear_conditions
      );
      if v_required_rank is not null
        and not public.coaching_rank_meets_target(p_rank, v_required_rank) then
        return jsonb_build_object(
          'ok', false,
          'cleared', false,
          'reason', 'rank_not_met',
          'required_rank', v_required_rank,
          'achieved_rank', p_rank,
          'task_id', p_task_id
        );
      end if;
    end if;
  end if;

  return public.coaching_internal_complete_day_task(v_task.user_id, p_task_id, p_rank, p_metadata, 'play');
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Skip RPCs: individual plan task skip & slide embedded game task skip
-- ---------------------------------------------------------------------------

create or replace function public.skip_coaching_day_task(
  p_task_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_is_admin boolean := false;
  v_task public.coaching_day_tasks%rowtype;
  v_day_before boolean := false;
  v_day_after public.coaching_days%rowtype;
  v_slide_course_slug text;
begin
  if v_caller is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select coalesce(p.is_admin, false) into v_is_admin from public.profiles p where p.id = v_caller;

  if not v_is_admin and not public.caller_can_read_coaching() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select t.*
    into v_task
  from public.coaching_day_tasks t
  where t.id = p_task_id;

  if v_task.id is null then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  if v_task.user_id <> v_caller and not v_is_admin then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if not public.coaching_day_is_reachable(v_task.day_id, v_task.user_id) then
    raise exception 'day not yet available' using errcode = '22023';
  end if;

  if v_task.task_type = 'text_report' then
    raise exception 'text_report task cannot be skipped' using errcode = '22023';
  end if;

  if v_task.task_type = 'slide' and v_task.slide_id is not null then
    select c.slug
      into v_slide_course_slug
    from public.coaching_slides s
    join public.coaching_slide_courses c on c.id = s.course_id
    where s.id = v_task.slide_id;

    if v_slide_course_slug = 'onboarding-questionnaire' then
      raise exception 'initial questionnaire cannot be skipped' using errcode = '22023';
    end if;
  end if;

  select coalesce(d.is_completed, false)
    into v_day_before
  from public.coaching_days d
  where d.id = v_task.day_id;

  -- Never downgrade a normally cleared task
  if v_task.is_completed is true and (v_task.clear_source = 'play' or v_task.clear_source is null) then
    select d.* into v_day_after from public.coaching_days d where d.id = v_task.day_id;
    return jsonb_build_object(
      'ok', true,
      'task_id', p_task_id,
      'already_full_cleared', true,
      'day_id', v_task.day_id,
      'day_is_completed', coalesce(v_day_after.is_completed, false),
      'day_completion_status', coalesce(v_day_after.completion_status, 'incomplete'),
      'day_just_completed', false
    );
  end if;

  update public.coaching_day_tasks
  set
    is_completed = true,
    completed_at = coalesce(completed_at, pg_catalog.now()),
    clear_source = 'skip',
    updated_at = pg_catalog.now()
  where id = p_task_id;

  -- Keep slide tab parity: mark slide as partial if not yet cleared (never downgrade full)
  if v_task.task_type = 'slide' and v_task.slide_id is not null then
    insert into public.coaching_user_slide_progress (
      user_id,
      slide_id,
      is_cleared,
      completion_status,
      cleared_at,
      attempt_count,
      updated_at
    ) values (
      v_task.user_id,
      v_task.slide_id,
      true,
      'partial',
      pg_catalog.now(),
      0,
      pg_catalog.now()
    )
    on conflict (user_id, slide_id) do update
    set
      is_cleared = true,
      completion_status = case
        when public.coaching_user_slide_progress.completion_status = 'full' then 'full'
        else 'partial'
      end,
      cleared_at = coalesce(public.coaching_user_slide_progress.cleared_at, pg_catalog.now()),
      updated_at = pg_catalog.now();
  end if;

  perform public.coaching_refresh_day_completion(v_task.day_id);

  select d.* into v_day_after from public.coaching_days d where d.id = v_task.day_id;

  return jsonb_build_object(
    'ok', true,
    'task_id', p_task_id,
    'clear_source', 'skip',
    'day_id', v_task.day_id,
    'day_is_completed', coalesce(v_day_after.is_completed, false),
    'day_completion_status', coalesce(v_day_after.completion_status, 'incomplete'),
    'day_just_completed', (not v_day_before and coalesce(v_day_after.is_completed, false))
  );
end;
$$;

create or replace function public.skip_coaching_slide_embedded_task(
  p_slide_id uuid,
  p_block_id text,
  p_coaching_task_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_is_admin boolean := false;
  v_slide public.coaching_slides%rowtype;
  v_course_published boolean := false;
  v_task public.coaching_day_tasks%rowtype;
  v_block_id text := btrim(coalesce(p_block_id, ''));
  v_block_exists boolean := false;
  v_embedded_total integer := 0;
  v_embedded_done integer := 0;
  v_embedded_full integer := 0;
  v_embedded_skip integer := 0;
  v_embedded_required integer := 0;
  v_embedded_satisfied boolean := true;
  v_embedded_fully_satisfied boolean := true;
begin
  if v_caller is null or not public.caller_can_read_coaching() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if not public.coaching_can_access_slide(v_caller, p_slide_id, p_coaching_task_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if v_block_id = '' then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  select coalesce(p.is_admin, false) into v_is_admin from public.profiles p where p.id = v_caller;

  select s.* into v_slide from public.coaching_slides s where s.id = p_slide_id;
  if v_slide.id is not null then
    select coalesce(c.is_published, false)
      into v_course_published
    from public.coaching_slide_courses c
    where c.id = v_slide.course_id;
  end if;

  if v_slide.id is null or (not v_is_admin and (v_slide.is_published is not true or v_course_published is not true)) then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  select exists (
    select 1
    from jsonb_array_elements(coalesce(v_slide.blocks, '[]'::jsonb)) as elem
    where elem ->> 'type' = 'game_task'
      and btrim(coalesce(elem ->> 'id', '')) = v_block_id
  ) into v_block_exists;

  if not v_block_exists then
    raise exception 'invalid request' using errcode = '22023';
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

    -- Record skip in task scope (never downgrade an existing 'play')
    insert into public.coaching_slide_embedded_task_progress (
      user_id, slide_id, block_id, coaching_task_id, is_completed, completed_at, clear_source, updated_at
    ) values (
      v_caller, p_slide_id, v_block_id, p_coaching_task_id, true, pg_catalog.now(), 'skip', pg_catalog.now()
    )
    on conflict (user_id, slide_id, block_id, coaching_task_id) where coaching_task_id is not null
    do update set
      is_completed = true,
      completed_at = coalesce(public.coaching_slide_embedded_task_progress.completed_at, pg_catalog.now()),
      clear_source = case
        when public.coaching_slide_embedded_task_progress.clear_source = 'play' then 'play'
        else 'skip'
      end,
      updated_at = pg_catalog.now();

    -- Mirror to slide-level scope only if not already present (never downgrade existing 'play')
    insert into public.coaching_slide_embedded_task_progress (
      user_id, slide_id, block_id, coaching_task_id, is_completed, completed_at, clear_source, updated_at
    ) values (
      v_caller, p_slide_id, v_block_id, null, true, pg_catalog.now(), 'skip', pg_catalog.now()
    )
    on conflict (user_id, slide_id, block_id) where coaching_task_id is null
    do nothing;
  else
    insert into public.coaching_slide_embedded_task_progress (
      user_id, slide_id, block_id, coaching_task_id, is_completed, completed_at, clear_source, updated_at
    ) values (
      v_caller, p_slide_id, v_block_id, null, true, pg_catalog.now(), 'skip', pg_catalog.now()
    )
    on conflict (user_id, slide_id, block_id) where coaching_task_id is null
    do update set
      is_completed = true,
      completed_at = coalesce(public.coaching_slide_embedded_task_progress.completed_at, pg_catalog.now()),
      clear_source = case
        when public.coaching_slide_embedded_task_progress.clear_source = 'play' then 'play'
        else 'skip'
      end,
      updated_at = pg_catalog.now();
  end if;

  select st.total_count, st.completed_count, st.full_completed_count, st.skipped_count, st.required_count, st.is_satisfied, st.is_fully_satisfied
    into v_embedded_total, v_embedded_done, v_embedded_full, v_embedded_skip, v_embedded_required, v_embedded_satisfied, v_embedded_fully_satisfied
  from public.coaching_slide_embedded_task_status(v_caller, p_slide_id, p_coaching_task_id) st;

  return jsonb_build_object(
    'ok', true,
    'slide_id', p_slide_id,
    'block_id', v_block_id,
    'clear_source', 'skip',
    'embedded_tasks_total_count', coalesce(v_embedded_total, 0),
    'embedded_tasks_completed_count', coalesce(v_embedded_done, 0),
    'embedded_tasks_full_completed_count', coalesce(v_embedded_full, 0),
    'embedded_tasks_skipped_count', coalesce(v_embedded_skip, 0),
    'embedded_tasks_effective_required_count', coalesce(v_embedded_required, 0),
    'embedded_tasks_satisfied', coalesce(v_embedded_satisfied, true),
    'embedded_tasks_fully_satisfied', coalesce(v_embedded_fully_satisfied, true),
    'remaining_embedded_count', greatest(coalesce(v_embedded_required, 0) - coalesce(v_embedded_done, 0), 0)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Updated slide RPCs: play/skip sync, partial vs full status, monotonic upgrade
-- ---------------------------------------------------------------------------

create or replace function public.record_coaching_slide_embedded_task_clear(
  p_slide_id uuid,
  p_block_id text,
  p_coaching_task_id uuid default null,
  p_rank text default 'S'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_is_admin boolean := false;
  v_slide public.coaching_slides%rowtype;
  v_course_published boolean := false;
  v_task public.coaching_day_tasks%rowtype;
  v_block_id text := btrim(coalesce(p_block_id, ''));
  v_block jsonb := null;
  v_block_task_type text;
  v_block_target_ref text;
  v_block_launch jsonb;
  v_block_clear jsonb;
  v_required_rank text;
  v_goal_set_uuid uuid;
  v_embedded_total integer := 0;
  v_embedded_done integer := 0;
  v_embedded_full integer := 0;
  v_embedded_skip integer := 0;
  v_embedded_required integer := 0;
  v_embedded_satisfied boolean := true;
  v_embedded_fully_satisfied boolean := true;
  v_partial_task record;
begin
  if v_caller is null or not public.caller_can_read_coaching() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if not public.coaching_can_access_slide(v_caller, p_slide_id, p_coaching_task_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if v_block_id = '' then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  select coalesce(p.is_admin, false) into v_is_admin from public.profiles p where p.id = v_caller;

  select s.* into v_slide from public.coaching_slides s where s.id = p_slide_id;
  if v_slide.id is not null then
    select coalesce(c.is_published, false)
      into v_course_published
    from public.coaching_slide_courses c
    where c.id = v_slide.course_id;
  end if;

  if v_slide.id is null or (not v_is_admin and (v_slide.is_published is not true or v_course_published is not true)) then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  select elem
    into v_block
  from jsonb_array_elements(coalesce(v_slide.blocks, '[]'::jsonb)) as elem
  where elem ->> 'type' = 'game_task'
    and btrim(coalesce(elem ->> 'id', '')) = v_block_id
  limit 1;

  if v_block is null then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  v_block_task_type := btrim(coalesce(v_block ->> 'task_type', ''));
  v_block_target_ref := nullif(btrim(coalesce(v_block ->> 'target_ref_id', '')), '');
  v_block_launch := coalesce(v_block -> 'launch_config', '{}'::jsonb);
  v_block_clear := coalesce(v_block -> 'clear_conditions', '{}'::jsonb);

  if not v_is_admin then
    if v_block_task_type = 'training_goal_set' then
      v_goal_set_uuid := public.coaching_try_parse_uuid(
        coalesce(nullif(btrim(coalesce(v_block_launch ->> 'goalSetId', '')), ''), v_block_target_ref)
      );
      if v_goal_set_uuid is not null
        and not public.training_goal_set_meets_requirements(v_caller, v_goal_set_uuid) then
        return jsonb_build_object(
          'ok', false,
          'cleared', false,
          'reason', 'rank_not_met',
          'slide_id', p_slide_id,
          'block_id', v_block_id
        );
      end if;
    else
      v_required_rank := public.coaching_resolve_required_rank(
        v_block_task_type,
        v_block_target_ref,
        v_block_launch,
        v_block_clear
      );
      if v_required_rank is not null
        and not public.coaching_rank_meets_target(p_rank, v_required_rank) then
        return jsonb_build_object(
          'ok', false,
          'cleared', false,
          'reason', 'rank_not_met',
          'required_rank', v_required_rank,
          'achieved_rank', p_rank,
          'slide_id', p_slide_id,
          'block_id', v_block_id
        );
      end if;
    end if;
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

    insert into public.coaching_slide_embedded_task_progress (
      user_id, slide_id, block_id, coaching_task_id, is_completed, completed_at, clear_source, best_rank, updated_at
    ) values (
      v_caller, p_slide_id, v_block_id, p_coaching_task_id, true, pg_catalog.now(), 'play', nullif(btrim(p_rank), ''), pg_catalog.now()
    )
    on conflict (user_id, slide_id, block_id, coaching_task_id) where coaching_task_id is not null
    do update set
      is_completed = true,
      completed_at = coalesce(public.coaching_slide_embedded_task_progress.completed_at, pg_catalog.now()),
      clear_source = 'play',
      best_rank = coalesce(excluded.best_rank, public.coaching_slide_embedded_task_progress.best_rank),
      updated_at = pg_catalog.now();
  end if;

  -- Always sync normal clear to slide-level scope so Slides tab and Practice plan stay consistent
  insert into public.coaching_slide_embedded_task_progress (
    user_id, slide_id, block_id, coaching_task_id, is_completed, completed_at, clear_source, best_rank, updated_at
  ) values (
    v_caller, p_slide_id, v_block_id, null, true, pg_catalog.now(), 'play', nullif(btrim(p_rank), ''), pg_catalog.now()
  )
  on conflict (user_id, slide_id, block_id) where coaching_task_id is null
  do update set
    is_completed = true,
    completed_at = coalesce(public.coaching_slide_embedded_task_progress.completed_at, pg_catalog.now()),
    clear_source = 'play',
    best_rank = coalesce(excluded.best_rank, public.coaching_slide_embedded_task_progress.best_rank),
    updated_at = pg_catalog.now();

  -- Upgrade any skipped records for this user + slide + block across task scopes to 'play'
  update public.coaching_slide_embedded_task_progress p
  set
    is_completed = true,
    clear_source = 'play',
    best_rank = coalesce(nullif(btrim(p_rank), ''), p.best_rank),
    updated_at = pg_catalog.now()
  where p.user_id = v_caller
    and p.slide_id = p_slide_id
    and p.block_id = v_block_id
    and p.clear_source = 'skip';

  -- Also seed 'play' for already-completed partial/skipped slide day-tasks that had no row yet for this block
  for v_partial_task in
    select t.id
    from public.coaching_day_tasks t
    where t.user_id = v_caller
      and t.slide_id = p_slide_id
      and t.task_type = 'slide'
      and t.is_completed is true
      and t.clear_source in ('partial', 'skip', 'force')
  loop
    insert into public.coaching_slide_embedded_task_progress (
      user_id, slide_id, block_id, coaching_task_id, is_completed, completed_at, clear_source, best_rank, updated_at
    ) values (
      v_caller, p_slide_id, v_block_id, v_partial_task.id, true, pg_catalog.now(), 'play', nullif(btrim(p_rank), ''), pg_catalog.now()
    )
    on conflict (user_id, slide_id, block_id, coaching_task_id) where coaching_task_id is not null
    do update set
      is_completed = true,
      clear_source = 'play',
      best_rank = coalesce(excluded.best_rank, public.coaching_slide_embedded_task_progress.best_rank),
      updated_at = pg_catalog.now();
  end loop;

  perform public.coaching_refresh_slide_completion(v_caller, p_slide_id);

  select st.total_count, st.completed_count, st.full_completed_count, st.skipped_count, st.required_count, st.is_satisfied, st.is_fully_satisfied
    into v_embedded_total, v_embedded_done, v_embedded_full, v_embedded_skip, v_embedded_required, v_embedded_satisfied, v_embedded_fully_satisfied
  from public.coaching_slide_embedded_task_status(v_caller, p_slide_id, p_coaching_task_id) st;

  return jsonb_build_object(
    'ok', true,
    'slide_id', p_slide_id,
    'block_id', v_block_id,
    'clear_source', 'play',
    'embedded_tasks_total_count', coalesce(v_embedded_total, 0),
    'embedded_tasks_completed_count', coalesce(v_embedded_done, 0),
    'embedded_tasks_full_completed_count', coalesce(v_embedded_full, 0),
    'embedded_tasks_skipped_count', coalesce(v_embedded_skip, 0),
    'embedded_tasks_effective_required_count', coalesce(v_embedded_required, 0),
    'embedded_tasks_satisfied', coalesce(v_embedded_satisfied, true),
    'embedded_tasks_fully_satisfied', coalesce(v_embedded_fully_satisfied, true),
    'remaining_embedded_count', greatest(coalesce(v_embedded_required, 0) - coalesce(v_embedded_done, 0), 0)
  );
end;
$$;

create or replace function public.fetch_coaching_slide_detail(
  p_slide_id uuid,
  p_coaching_task_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_is_admin boolean := false;
  v_slide public.coaching_slides%rowtype;
  v_course_published boolean := false;
  v_questions jsonb := '[]'::jsonb;
  v_enriched_blocks jsonb := '[]'::jsonb;
  v_block jsonb;
  v_block_type text;
  v_block_task_type text;
  v_block_target_ref text;
  v_block_launch jsonb;
  v_block_clear jsonb;
  v_ear_mode text;
  v_resolved_rank text;
  v_q jsonb;
  v_opts jsonb;
  v_i integer;
  v_completed_embedded jsonb := '[]'::jsonb;
  v_full_completed_embedded jsonb := '[]'::jsonb;
  v_skipped_embedded jsonb := '[]'::jsonb;
  v_submission_count integer := 0;
  v_latest_submitted_at timestamptz := null;
  v_answered_in_context boolean := false;
  v_quiz_attempted_in_context boolean := false;
  v_task_ok boolean := false;
  v_embedded_total integer := 0;
  v_embedded_done integer := 0;
  v_embedded_full integer := 0;
  v_embedded_skip integer := 0;
  v_embedded_required integer := 0;
  v_embedded_satisfied boolean := true;
  v_embedded_fully_satisfied boolean := true;
  v_slide_completion_status text := 'incomplete';
begin
  if v_caller is null or not public.caller_can_read_coaching() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select coalesce(p.is_admin, false) into v_is_admin from public.profiles p where p.id = v_caller;

  select s.* into v_slide from public.coaching_slides s where s.id = p_slide_id;
  if v_slide.id is not null then
    select coalesce(c.is_published, false)
      into v_course_published
    from public.coaching_slide_courses c
    where c.id = v_slide.course_id;
  end if;

  if v_slide.id is null then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  if not v_is_admin and (v_slide.is_published is not true or v_course_published is not true) then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  if not public.coaching_can_access_slide(v_caller, p_slide_id, p_coaching_task_id) then
    return jsonb_build_object('locked', true);
  end if;

  if p_coaching_task_id is not null then
    select exists (
      select 1
      from public.coaching_day_tasks t
      where t.id = p_coaching_task_id
        and t.user_id = v_caller
        and t.slide_id = p_slide_id
    ) into v_task_ok;
    if not v_task_ok then
      p_coaching_task_id := null;
    end if;
  end if;

  for v_i in 0 .. coalesce(jsonb_array_length(v_slide.blocks), 0) - 1 loop
    v_block := v_slide.blocks -> v_i;
    v_block_type := coalesce(v_block ->> 'type', '');
    if v_block_type = 'game_task' then
      v_block_task_type := btrim(coalesce(v_block ->> 'task_type', ''));
      v_block_target_ref := nullif(btrim(coalesce(v_block ->> 'target_ref_id', '')), '');
      v_block_launch := coalesce(v_block -> 'launch_config', '{}'::jsonb);
      v_block_clear := coalesce(v_block -> 'clear_conditions', '{}'::jsonb);
      v_ear_mode := null;
      v_resolved_rank := null;

      if v_block_task_type = 'ear_training' then
        v_ear_mode := public.coaching_resolve_ear_training_mode(v_block_target_ref, v_block_launch);
        v_resolved_rank := public.coaching_resolve_required_rank(
          v_block_task_type,
          v_block_target_ref,
          v_block_launch,
          v_block_clear
        );
      elsif v_block_task_type = 'training' then
        v_resolved_rank := public.coaching_resolve_required_rank(
          v_block_task_type,
          v_block_target_ref,
          v_block_launch,
          v_block_clear
        );
      elsif v_block_task_type = 'training_goal_set' then
        v_resolved_rank := public.coaching_resolve_goal_set_rank_summary(
          v_block_target_ref,
          v_block_launch,
          v_block_clear
        );
      end if;

      v_block := v_block || jsonb_build_object(
        'ear_training_mode', v_ear_mode,
        'resolved_target_rank', v_resolved_rank
      );
    end if;
    v_enriched_blocks := v_enriched_blocks || jsonb_build_array(v_block);
  end loop;

  for v_i in 0 .. coalesce(jsonb_array_length(v_slide.quiz_questions), 0) - 1 loop
    v_q := v_slide.quiz_questions -> v_i;
    v_opts := coalesce(v_q -> 'options', '[]'::jsonb);
    v_questions := v_questions || jsonb_build_array(
      jsonb_build_object(
        'id', v_q -> 'id',
        'prompt', v_q -> 'prompt',
        'options', (
          select coalesce(jsonb_agg(jsonb_build_object('id', o -> 'id', 'label', o -> 'label')), '[]'::jsonb)
          from jsonb_array_elements(v_opts) o
        )
      )
    );
  end loop;

  select
    coalesce(jsonb_agg(distinct p.block_id), '[]'::jsonb),
    coalesce(jsonb_agg(distinct p.block_id) filter (where p.clear_source = 'play'), '[]'::jsonb),
    coalesce(jsonb_agg(distinct p.block_id) filter (where p.clear_source = 'skip'), '[]'::jsonb)
    into v_completed_embedded, v_full_completed_embedded, v_skipped_embedded
  from public.coaching_slide_embedded_task_progress p
  where p.user_id = v_caller
    and p.slide_id = p_slide_id
    and p.is_completed is true
    and (
      (p_coaching_task_id is null and p.coaching_task_id is null)
      or (p_coaching_task_id is not null and p.coaching_task_id = p_coaching_task_id)
    );

  select st.total_count, st.completed_count, st.full_completed_count, st.skipped_count, st.required_count, st.is_satisfied, st.is_fully_satisfied
    into v_embedded_total, v_embedded_done, v_embedded_full, v_embedded_skip, v_embedded_required, v_embedded_satisfied, v_embedded_fully_satisfied
  from public.coaching_slide_embedded_task_status(v_caller, p_slide_id, p_coaching_task_id) st;

  select coalesce(pr.completion_status, case when pr.is_cleared is true then 'full' else 'incomplete' end)
    into v_slide_completion_status
  from public.coaching_user_slide_progress pr
  where pr.user_id = v_caller
    and pr.slide_id = p_slide_id;

  v_slide_completion_status := coalesce(v_slide_completion_status, 'incomplete');

  select count(*)::integer, max(r.created_at)
    into v_submission_count, v_latest_submitted_at
  from public.coaching_questionnaire_responses r
  where r.user_id = v_caller
    and r.slide_id = p_slide_id;

  select exists (
    select 1
    from public.coaching_questionnaire_responses r
    where r.user_id = v_caller
      and r.slide_id = p_slide_id
      and (p_coaching_task_id is null or r.coaching_task_id = p_coaching_task_id)
  ) into v_answered_in_context;

  if p_coaching_task_id is not null then
    select exists (
      select 1
      from public.coaching_slide_quiz_task_attempts a
      where a.user_id = v_caller
        and a.slide_id = p_slide_id
        and a.coaching_task_id = p_coaching_task_id
    ) into v_quiz_attempted_in_context;
  else
    select exists (
      select 1
      from public.coaching_user_slide_progress pr
      where pr.user_id = v_caller
        and pr.slide_id = p_slide_id
        and pr.attempt_count > 0
    ) into v_quiz_attempted_in_context;
  end if;

  return jsonb_build_object(
    'locked', false,
    'id', v_slide.id,
    'course_id', v_slide.course_id,
    'order_index', v_slide.order_index,
    'title', v_slide.title,
    'title_en', v_slide.title_en,
    'blocks', v_enriched_blocks,
    'quiz_questions', v_questions,
    'questionnaire_questions', coalesce(v_slide.questionnaire_questions, '[]'::jsonb),
    'completed_embedded_task_ids', v_completed_embedded,
    'full_completed_embedded_task_ids', v_full_completed_embedded,
    'skipped_embedded_task_ids', v_skipped_embedded,
    'embedded_tasks_required_count', v_slide.embedded_tasks_required_count,
    'embedded_tasks_total_count', coalesce(v_embedded_total, 0),
    'embedded_tasks_completed_count', coalesce(v_embedded_done, 0),
    'embedded_tasks_full_completed_count', coalesce(v_embedded_full, 0),
    'embedded_tasks_skipped_count', coalesce(v_embedded_skip, 0),
    'embedded_tasks_effective_required_count', coalesce(v_embedded_required, 0),
    'embedded_tasks_satisfied', coalesce(v_embedded_satisfied, true),
    'embedded_tasks_fully_satisfied', coalesce(v_embedded_fully_satisfied, true),
    'slide_completion_status', v_slide_completion_status,
    'questionnaire_submission_count', v_submission_count,
    'questionnaire_answered_in_context', v_answered_in_context,
    'quiz_attempted_in_context', v_quiz_attempted_in_context,
    'latest_questionnaire_submitted_at', v_latest_submitted_at
  );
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
  v_is_admin boolean := false;
  v_slide public.coaching_slides%rowtype;
  v_course_published boolean := false;
  v_results jsonb := '[]'::jsonb;
  v_total_count integer := 0;
  v_correct_count integer := 0;
  v_all_correct boolean := true;
  v_should_clear boolean := false;
  v_embedded_total integer := 0;
  v_embedded_done integer := 0;
  v_embedded_full integer := 0;
  v_embedded_skip integer := 0;
  v_embedded_required integer := 0;
  v_embedded_satisfied boolean := true;
  v_embedded_fully_satisfied boolean := true;
  v_questionnaire_count integer := 0;
  v_questionnaire_answered boolean := true;
  v_completion_status text := 'full';
  v_task_source text := 'play';
  v_task_result jsonb := null;
  v_i integer;
  v_q jsonb;
  v_qid text;
  v_expected text;
  v_given text;
  v_correct boolean;
  v_task public.coaching_day_tasks%rowtype;
begin
  if v_caller is null or not public.caller_can_read_coaching() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if not public.coaching_can_access_slide(v_caller, p_slide_id, p_coaching_task_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select coalesce(p.is_admin, false) into v_is_admin from public.profiles p where p.id = v_caller;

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

  select s.* into v_slide from public.coaching_slides s where s.id = p_slide_id;
  if v_slide.id is not null then
    select coalesce(c.is_published, false)
      into v_course_published
    from public.coaching_slide_courses c
    where c.id = v_slide.course_id;
  end if;

  if v_slide.id is null or (not v_is_admin and (v_slide.is_published is not true or v_course_published is not true)) then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  v_total_count := coalesce(jsonb_array_length(v_slide.quiz_questions), 0);
  if v_total_count = 0 then
    raise exception 'slide has no quiz questions' using errcode = '22023';
  end if;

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

  select st.total_count, st.completed_count, st.full_completed_count, st.skipped_count, st.required_count, st.is_satisfied, st.is_fully_satisfied
    into v_embedded_total, v_embedded_done, v_embedded_full, v_embedded_skip, v_embedded_required, v_embedded_satisfied, v_embedded_fully_satisfied
  from public.coaching_slide_embedded_task_status(v_caller, p_slide_id, p_coaching_task_id) st;

  v_questionnaire_count := coalesce(jsonb_array_length(v_slide.questionnaire_questions), 0);
  if v_questionnaire_count > 0 then
    select exists (
      select 1
      from public.coaching_questionnaire_responses r
      where r.user_id = v_caller
        and r.slide_id = p_slide_id
        and (p_coaching_task_id is null or r.coaching_task_id = p_coaching_task_id)
    ) into v_questionnaire_answered;
  end if;

  v_should_clear := (v_all_correct or coalesce(p_mark_cleared, false) is true)
    and coalesce(v_embedded_satisfied, true) is true
    and coalesce(v_questionnaire_answered, true) is true;

  v_completion_status := case when coalesce(v_embedded_fully_satisfied, true) then 'full' else 'partial' end;
  v_task_source := case when coalesce(v_embedded_fully_satisfied, true) then 'play' else 'partial' end;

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

  if p_coaching_task_id is not null and v_task.id is not null then
    insert into public.coaching_slide_quiz_task_attempts (
      user_id, slide_id, coaching_task_id, attempted_at
    ) values (
      v_caller, p_slide_id, p_coaching_task_id, pg_catalog.now()
    )
    on conflict (user_id, slide_id, coaching_task_id) do update
    set attempted_at = pg_catalog.now();
  end if;

  if v_should_clear then
    update public.coaching_user_slide_progress
    set is_cleared = true,
        completion_status = case
          when public.coaching_user_slide_progress.completion_status = 'full' then 'full'
          else v_completion_status
        end,
        cleared_at = coalesce(cleared_at, pg_catalog.now()),
        updated_at = pg_catalog.now()
    where user_id = v_caller and slide_id = p_slide_id;

    if p_coaching_task_id is not null and v_task.id is not null then
      v_task_result := public.coaching_internal_complete_day_task(
        v_caller,
        p_coaching_task_id,
        case when v_all_correct then 'S' else 'good' end,
        jsonb_build_object('correct_count', v_correct_count, 'total_count', v_total_count),
        v_task_source
      );
    elsif v_completion_status = 'full' then
      perform public.coaching_refresh_slide_completion(v_caller, p_slide_id);
    end if;
  end if;

  return jsonb_build_object(
    'all_correct', v_all_correct,
    'correct_count', v_correct_count,
    'total_count', v_total_count,
    'cleared', v_should_clear,
    'completion_status', case when v_should_clear then v_completion_status else 'incomplete' end,
    'results', v_results,
    'embedded_tasks_satisfied', coalesce(v_embedded_satisfied, true),
    'embedded_tasks_fully_satisfied', coalesce(v_embedded_fully_satisfied, true),
    'remaining_embedded_count', greatest(coalesce(v_embedded_required, 0) - coalesce(v_embedded_done, 0), 0),
    'day_just_completed', coalesce((v_task_result ->> 'day_just_completed')::boolean, false),
    'day_completion_status', v_task_result ->> 'day_completion_status'
  );
end;
$$;

create or replace function public.submit_coaching_slide_questionnaire(
  p_slide_id uuid,
  p_answers jsonb,
  p_coaching_task_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_is_admin boolean := false;
  v_slide public.coaching_slides%rowtype;
  v_course_published boolean := false;
  v_task public.coaching_day_tasks%rowtype;
  v_q jsonb;
  v_qid text;
  v_qtype text;
  v_required boolean;
  v_val jsonb;
  v_i integer;
  v_total integer;
  v_response_id uuid;
  v_embedded_total integer := 0;
  v_embedded_done integer := 0;
  v_embedded_full integer := 0;
  v_embedded_skip integer := 0;
  v_embedded_required integer := 0;
  v_embedded_satisfied boolean := true;
  v_embedded_fully_satisfied boolean := true;
  v_quiz_count integer := 0;
  v_quiz_attempted boolean := true;
  v_cleared boolean := false;
  v_completion_status text := 'full';
  v_task_source text := 'play';
  v_task_result jsonb := null;
begin
  if v_caller is null or not public.caller_can_read_coaching() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if not public.coaching_can_access_slide(v_caller, p_slide_id, p_coaching_task_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select coalesce(p.is_admin, false) into v_is_admin from public.profiles p where p.id = v_caller;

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

  select s.* into v_slide from public.coaching_slides s where s.id = p_slide_id;
  if v_slide.id is not null then
    select coalesce(c.is_published, false)
      into v_course_published
    from public.coaching_slide_courses c
    where c.id = v_slide.course_id;
  end if;

  if v_slide.id is null or (not v_is_admin and (v_slide.is_published is not true or v_course_published is not true)) then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  v_total := coalesce(jsonb_array_length(v_slide.questionnaire_questions), 0);
  if v_total = 0 then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  for v_i in 0 .. v_total - 1 loop
    v_q := v_slide.questionnaire_questions -> v_i;
    v_qid := v_q ->> 'id';
    v_qtype := coalesce(v_q ->> 'type', 'text');
    v_required := (v_q -> 'required') = 'true'::jsonb;
    if v_required and v_qid is not null then
      v_val := coalesce(p_answers, '{}'::jsonb) -> v_qid;
      if v_val is null or v_val = 'null'::jsonb then
        raise exception 'missing required answer: %', v_qid using errcode = '22023';
      end if;
      if v_qtype = 'multi_choice' then
        if jsonb_typeof(v_val) <> 'array' or jsonb_array_length(v_val) = 0 then
          raise exception 'missing required answer: %', v_qid using errcode = '22023';
        end if;
        if exists (
          select 1
          from jsonb_array_elements(v_val) elem
          where jsonb_typeof(elem) <> 'string' or btrim(elem #>> '{}') = ''
        ) then
          raise exception 'invalid answer value: %', v_qid using errcode = '22023';
        end if;
      else
        if jsonb_typeof(v_val) <> 'string' or btrim(v_val #>> '{}') = '' then
          raise exception 'missing required answer: %', v_qid using errcode = '22023';
        end if;
      end if;
    end if;
  end loop;

  insert into public.coaching_questionnaire_responses (
    user_id,
    slide_id,
    coaching_task_id,
    answers
  ) values (
    v_caller,
    p_slide_id,
    p_coaching_task_id,
    coalesce(p_answers, '{}'::jsonb)
  )
  returning id into v_response_id;

  select st.total_count, st.completed_count, st.full_completed_count, st.skipped_count, st.required_count, st.is_satisfied, st.is_fully_satisfied
    into v_embedded_total, v_embedded_done, v_embedded_full, v_embedded_skip, v_embedded_required, v_embedded_satisfied, v_embedded_fully_satisfied
  from public.coaching_slide_embedded_task_status(v_caller, p_slide_id, p_coaching_task_id) st;

  v_quiz_count := coalesce(jsonb_array_length(v_slide.quiz_questions), 0);
  if v_quiz_count > 0 then
    if p_coaching_task_id is not null then
      select exists (
        select 1
        from public.coaching_slide_quiz_task_attempts a
        where a.user_id = v_caller
          and a.slide_id = p_slide_id
          and a.coaching_task_id = p_coaching_task_id
      ) into v_quiz_attempted;
    else
      select exists (
        select 1
        from public.coaching_user_slide_progress pr
        where pr.user_id = v_caller
          and pr.slide_id = p_slide_id
          and pr.attempt_count > 0
      ) into v_quiz_attempted;
    end if;
  end if;

  v_cleared := coalesce(v_embedded_satisfied, true) and coalesce(v_quiz_attempted, true);
  v_completion_status := case when coalesce(v_embedded_fully_satisfied, true) then 'full' else 'partial' end;
  v_task_source := case when coalesce(v_embedded_fully_satisfied, true) then 'play' else 'partial' end;

  if v_cleared then
    insert into public.coaching_user_slide_progress (
      user_id,
      slide_id,
      is_cleared,
      completion_status,
      cleared_at,
      attempt_count,
      updated_at
    )
    values (
      v_caller,
      p_slide_id,
      true,
      v_completion_status,
      pg_catalog.now(),
      0,
      pg_catalog.now()
    )
    on conflict (user_id, slide_id) do update
    set is_cleared = true,
        completion_status = case
          when public.coaching_user_slide_progress.completion_status = 'full' then 'full'
          else excluded.completion_status
        end,
        cleared_at = coalesce(public.coaching_user_slide_progress.cleared_at, pg_catalog.now()),
        updated_at = pg_catalog.now();

    if p_coaching_task_id is not null and v_task.id is not null then
      v_task_result := public.coaching_internal_complete_day_task(
        v_caller,
        p_coaching_task_id,
        'done',
        jsonb_build_object('questionnaire_response_id', v_response_id),
        v_task_source
      );
    elsif v_completion_status = 'full' then
      perform public.coaching_refresh_slide_completion(v_caller, p_slide_id);
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'response_id', v_response_id,
    'cleared', v_cleared,
    'completion_status', case when v_cleared then v_completion_status else 'incomplete' end,
    'embedded_tasks_satisfied', coalesce(v_embedded_satisfied, true),
    'embedded_tasks_fully_satisfied', coalesce(v_embedded_fully_satisfied, true),
    'remaining_embedded_count', greatest(coalesce(v_embedded_required, 0) - coalesce(v_embedded_done, 0), 0),
    'day_just_completed', coalesce((v_task_result ->> 'day_just_completed')::boolean, false),
    'day_completion_status', v_task_result ->> 'day_completion_status'
  );
end;
$$;

create or replace function public.complete_coaching_slide(
  p_slide_id uuid,
  p_coaching_task_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_is_admin boolean := false;
  v_slide public.coaching_slides%rowtype;
  v_course_published boolean := false;
  v_task public.coaching_day_tasks%rowtype;
  v_embedded_total integer := 0;
  v_embedded_done integer := 0;
  v_embedded_full integer := 0;
  v_embedded_skip integer := 0;
  v_embedded_required integer := 0;
  v_embedded_satisfied boolean := true;
  v_embedded_fully_satisfied boolean := true;
  v_questionnaire_count integer := 0;
  v_questionnaire_answered boolean := false;
  v_quiz_count integer := 0;
  v_quiz_attempted boolean := false;
  v_completion_status text := 'full';
  v_task_source text := 'play';
  v_task_result jsonb := null;
begin
  if v_caller is null or not public.caller_can_read_coaching() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if not public.coaching_can_access_slide(v_caller, p_slide_id, p_coaching_task_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select coalesce(p.is_admin, false) into v_is_admin from public.profiles p where p.id = v_caller;

  select s.* into v_slide from public.coaching_slides s where s.id = p_slide_id;
  if v_slide.id is not null then
    select coalesce(c.is_published, false)
      into v_course_published
    from public.coaching_slide_courses c
    where c.id = v_slide.course_id;
  end if;

  if v_slide.id is null or (not v_is_admin and (v_slide.is_published is not true or v_course_published is not true)) then
    raise exception 'invalid request' using errcode = '22023';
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

  select st.total_count, st.completed_count, st.full_completed_count, st.skipped_count, st.required_count, st.is_satisfied, st.is_fully_satisfied
    into v_embedded_total, v_embedded_done, v_embedded_full, v_embedded_skip, v_embedded_required, v_embedded_satisfied, v_embedded_fully_satisfied
  from public.coaching_slide_embedded_task_status(v_caller, p_slide_id, p_coaching_task_id) st;

  if coalesce(v_embedded_satisfied, true) is not true then
    return jsonb_build_object(
      'ok', false,
      'cleared', false,
      'reason', 'embedded_tasks_incomplete',
      'remaining_embedded_count', greatest(coalesce(v_embedded_required, 0) - coalesce(v_embedded_done, 0), 0)
    );
  end if;

  v_questionnaire_count := coalesce(jsonb_array_length(v_slide.questionnaire_questions), 0);
  if v_questionnaire_count > 0 then
    select exists (
      select 1
      from public.coaching_questionnaire_responses r
      where r.user_id = v_caller
        and r.slide_id = p_slide_id
        and (p_coaching_task_id is null or r.coaching_task_id = p_coaching_task_id)
    ) into v_questionnaire_answered;
    if not v_questionnaire_answered then
      return jsonb_build_object(
        'ok', false,
        'cleared', false,
        'reason', 'questionnaire_required',
        'remaining_embedded_count', 0
      );
    end if;
  end if;

  v_quiz_count := coalesce(jsonb_array_length(v_slide.quiz_questions), 0);
  if v_quiz_count > 0 then
    if p_coaching_task_id is not null then
      select exists (
        select 1
        from public.coaching_slide_quiz_task_attempts a
        where a.user_id = v_caller
          and a.slide_id = p_slide_id
          and a.coaching_task_id = p_coaching_task_id
      ) into v_quiz_attempted;
    else
      select exists (
        select 1
        from public.coaching_user_slide_progress pr
        where pr.user_id = v_caller
          and pr.slide_id = p_slide_id
          and pr.attempt_count > 0
      ) into v_quiz_attempted;
    end if;
    if not v_quiz_attempted then
      return jsonb_build_object(
        'ok', false,
        'cleared', false,
        'reason', 'quiz_required',
        'remaining_embedded_count', 0
      );
    end if;
  end if;

  v_completion_status := case when coalesce(v_embedded_fully_satisfied, true) then 'full' else 'partial' end;
  v_task_source := case when coalesce(v_embedded_fully_satisfied, true) then 'play' else 'partial' end;

  insert into public.coaching_user_slide_progress (
    user_id,
    slide_id,
    is_cleared,
    completion_status,
    cleared_at,
    attempt_count,
    updated_at
  ) values (
    v_caller,
    p_slide_id,
    true,
    v_completion_status,
    pg_catalog.now(),
    case when v_quiz_count > 0 then 1 else 0 end,
    pg_catalog.now()
  )
  on conflict (user_id, slide_id) do update
  set is_cleared = true,
      completion_status = case
        when public.coaching_user_slide_progress.completion_status = 'full' then 'full'
        else excluded.completion_status
      end,
      cleared_at = coalesce(public.coaching_user_slide_progress.cleared_at, pg_catalog.now()),
      updated_at = pg_catalog.now();

  if p_coaching_task_id is not null and v_task.id is not null then
    v_task_result := public.coaching_internal_complete_day_task(
      v_caller,
      p_coaching_task_id,
      'done',
      jsonb_build_object(
        'completed_embedded_count', v_embedded_done,
        'full_completed_embedded_count', v_embedded_full,
        'required_embedded_count', v_embedded_required
      ),
      v_task_source
    );
  elsif v_completion_status = 'full' then
    perform public.coaching_refresh_slide_completion(v_caller, p_slide_id);
  end if;

  return jsonb_build_object(
    'ok', true,
    'cleared', true,
    'completion_status', v_completion_status,
    'remaining_embedded_count', 0,
    'day_just_completed', coalesce((v_task_result ->> 'day_just_completed')::boolean, false),
    'day_completion_status', v_task_result ->> 'day_completion_status'
  );
end;
$$;

-- Keep legacy force_clear_coaching_day consistent with completion_status ('partial')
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
  v_is_admin boolean := false;
begin
  if v_caller is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select d.* into v_day from public.coaching_days d where d.id = p_day_id;
  if v_day.id is null then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  select coalesce(p.is_admin, false) into v_is_admin from public.profiles p where p.id = v_caller;

  if v_day.user_id <> p_target_user_id then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  if not v_is_admin and p_target_user_id <> v_caller then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if not v_is_admin and not public.caller_can_read_coaching() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if not public.coaching_day_is_reachable(p_day_id, p_target_user_id) then
    raise exception 'day not yet available' using errcode = '22023';
  end if;

  if v_day.is_completed is true then
    return jsonb_build_object('ok', true, 'day_id', p_day_id, 'already_completed', true);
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
    completion_status = 'partial',
    clear_source = 'force',
    cleared_by = v_caller,
    updated_at = pg_catalog.now()
  where d.id = p_day_id
    and d.is_completed is not true;

  return jsonb_build_object('ok', true, 'day_id', p_day_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Endless per-block review queue helpers & RPCs
-- ---------------------------------------------------------------------------

-- Canonical deduplication key for a reviewable game task (identical game + conditions = same key)
create or replace function public.coaching_review_item_key(
  p_task_type text,
  p_target_ref_id text,
  p_launch_config jsonb,
  p_clear_conditions jsonb
)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_type text := lower(btrim(coalesce(p_task_type, '')));
  v_cfg jsonb := coalesce(p_launch_config, '{}'::jsonb);
  v_cond jsonb := coalesce(p_clear_conditions, '{}'::jsonb);
  v_target text;
  v_cond_sig text;
begin
  if v_type = 'training' then
    v_target := lower(btrim(coalesce(nullif(btrim(coalesce(v_cfg ->> 'trainingId', '')), ''), nullif(btrim(coalesce(p_target_ref_id, '')), ''), '')));
  elsif v_type = 'training_goal_set' then
    v_target := lower(btrim(coalesce(nullif(btrim(coalesce(v_cfg ->> 'goalSetId', '')), ''), nullif(btrim(coalesce(p_target_ref_id, '')), ''), '')));
  elsif v_type = 'survival' then
    v_target := lower(btrim(coalesce(v_cfg ->> 'mapCategory', 'basic')))
      || ':' || btrim(coalesce(v_cfg ->> 'stageNumber', ''))
      || ':' || case when (v_cfg -> 'is_survival_tutorial') = 'true'::jsonb then 'tut' else 'std' end;
  else
    v_target := lower(btrim(coalesce(nullif(btrim(coalesce(v_cfg ->> 'stageId', '')), ''), nullif(btrim(coalesce(p_target_ref_id, '')), ''), '')));
  end if;

  v_cond_sig :=
    'k=' || coalesce(v_cond ->> 'key', '0')
    || '|s=' || coalesce(v_cond ->> 'speed', '1')
    || '|r=' || upper(btrim(coalesce(v_cond ->> 'rank', '')))
    || '|c=' || coalesce(v_cond ->> 'count', '1')
    || '|n=' || lower(btrim(coalesce(v_cond ->> 'notation_setting', 'default')));

  return v_type || '::' || v_target || '::' || v_cond_sig;
end;
$$;

-- Extract deduplicated review candidates strictly from completed, reachable steps of a single block
create or replace function public.coaching_block_review_candidates(
  p_user_id uuid,
  p_cycle_id uuid
)
returns table (
  item_key text,
  source_type text,
  source_task_id uuid,
  slide_id uuid,
  block_id text,
  task_type text,
  title text,
  title_en text,
  description text,
  description_en text,
  target_ref_id text,
  launch_config jsonb,
  clear_conditions jsonb,
  ear_training_mode text,
  resolved_target_rank text,
  has_unmastered_source boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with completed_steps as (
    select d.id as day_id, d.day_number
    from public.coaching_days d
    where d.cycle_id = p_cycle_id
      and d.user_id = p_user_id
      and d.is_completed is true
      and d.scheduled_date <= public.coaching_user_local_today(p_user_id)
  ),
  direct_games as (
    select
      public.coaching_review_item_key(t.task_type, t.target_ref_id, t.launch_config, t.clear_conditions) as item_key,
      'day_task'::text as source_type,
      t.id as source_task_id,
      null::uuid as slide_id,
      null::text as block_id,
      t.task_type,
      t.title,
      t.title_en,
      t.description,
      t.description_en,
      t.target_ref_id,
      coalesce(t.launch_config, '{}'::jsonb) as launch_config,
      coalesce(t.clear_conditions, '{}'::jsonb) as clear_conditions,
      (t.is_completed is not true or t.clear_source in ('skip', 'partial', 'force')) as is_unmastered,
      cs.day_number,
      t.order_index,
      0 as sub_index
    from completed_steps cs
    join public.coaching_day_tasks t on t.day_id = cs.day_id and t.user_id = p_user_id
    where t.task_type in (
      'defense',
      'ear_training',
      'survival',
      'training',
      'training_goal_set',
      'balloon_rush',
      'fantasy'
    )
  ),
  slide_embedded_games as (
    select
      public.coaching_review_item_key(
        btrim(coalesce(b.elem ->> 'task_type', '')),
        nullif(btrim(coalesce(b.elem ->> 'target_ref_id', '')), ''),
        coalesce(b.elem -> 'launch_config', '{}'::jsonb),
        coalesce(b.elem -> 'clear_conditions', '{}'::jsonb)
      ) as item_key,
      'slide_embedded'::text as source_type,
      t.id as source_task_id,
      s.id as slide_id,
      btrim(coalesce(b.elem ->> 'id', '')) as block_id,
      btrim(coalesce(b.elem ->> 'task_type', '')) as task_type,
      coalesce(nullif(btrim(coalesce(b.elem ->> 'title', '')), ''), s.title) as title,
      coalesce(nullif(btrim(coalesce(b.elem ->> 'title_en', '')), ''), s.title_en) as title_en,
      coalesce(b.elem ->> 'description', '') as description,
      coalesce(b.elem ->> 'description_en', '') as description_en,
      nullif(btrim(coalesce(b.elem ->> 'target_ref_id', '')), '') as target_ref_id,
      coalesce(b.elem -> 'launch_config', '{}'::jsonb) as launch_config,
      coalesce(b.elem -> 'clear_conditions', '{}'::jsonb) as clear_conditions,
      not exists (
        select 1
        from public.coaching_slide_embedded_task_progress ep
        where ep.user_id = p_user_id
          and ep.slide_id = s.id
          and ep.block_id = btrim(coalesce(b.elem ->> 'id', ''))
          and ep.coaching_task_id = t.id
          and ep.is_completed is true
          and ep.clear_source = 'play'
      ) as is_unmastered,
      cs.day_number,
      t.order_index,
      b.ord::integer as sub_index
    from completed_steps cs
    join public.coaching_day_tasks t
      on t.day_id = cs.day_id
      and t.user_id = p_user_id
      and t.task_type = 'slide'
      and t.slide_id is not null
    join public.coaching_slides s
      on s.id = t.slide_id
      and s.is_published is true
    cross join lateral jsonb_array_elements(coalesce(s.blocks, '[]'::jsonb)) with ordinality as b(elem, ord)
    where b.elem ->> 'type' = 'game_task'
      and nullif(btrim(coalesce(b.elem ->> 'id', '')), '') is not null
      and btrim(coalesce(b.elem ->> 'task_type', '')) in (
        'defense',
        'ear_training',
        'survival',
        'training',
        'training_goal_set',
        'balloon_rush',
        'fantasy'
      )
  ),
  all_raw as (
    select * from direct_games
    union all
    select * from slide_embedded_games
  ),
  unmastered_flags as (
    select
      ar.item_key,
      bool_or(ar.is_unmastered) as has_unmastered_source
    from all_raw ar
    group by ar.item_key
  ),
  deduped as (
    select distinct on (ar.item_key)
      ar.item_key,
      ar.source_type,
      ar.source_task_id,
      ar.slide_id,
      ar.block_id,
      ar.task_type,
      ar.title,
      ar.title_en,
      ar.description,
      ar.description_en,
      ar.target_ref_id,
      ar.launch_config,
      ar.clear_conditions,
      uf.has_unmastered_source
    from all_raw ar
    join unmastered_flags uf on uf.item_key = ar.item_key
    order by ar.item_key, ar.is_unmastered desc, ar.day_number desc, ar.order_index asc, ar.sub_index asc
  )
  select
    d.item_key,
    d.source_type,
    d.source_task_id,
    d.slide_id,
    d.block_id,
    d.task_type,
    d.title,
    d.title_en,
    d.description,
    d.description_en,
    d.target_ref_id,
    d.launch_config,
    d.clear_conditions,
    case
      when d.task_type = 'ear_training'
        then public.coaching_resolve_ear_training_mode(d.target_ref_id, d.launch_config)
      else null
    end as ear_training_mode,
    case
      when d.task_type = 'training_goal_set'
        then public.coaching_resolve_goal_set_rank_summary(d.target_ref_id, d.launch_config, d.clear_conditions)
      when d.task_type in ('training', 'ear_training')
        then public.coaching_resolve_required_rank(d.task_type, d.target_ref_id, d.launch_config, d.clear_conditions)
      else null
    end as resolved_target_rank,
    d.has_unmastered_source
  from deduped d;
$$;

create or replace function public.get_or_init_coaching_review_state(
  p_cycle_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_is_admin boolean := false;
  v_cycle public.coaching_cycles%rowtype;
  v_owner_id uuid;
  v_state public.coaching_block_review_states%rowtype;
  v_candidate_keys text[] := array[]::text[];
  v_existing_queue text[] := array[]::text[];
  v_existing_known text[] := array[]::text[];
  v_filtered_queue text[] := array[]::text[];
  v_head_part text[] := array[]::text[];
  v_tail_part text[] := array[]::text[];
  v_new_keys text[] := array[]::text[];
  v_shuffled_tail text[] := array[]::text[];
  v_next_queue text[] := array[]::text[];
  v_next_index integer := 0;
  v_next_key text := null;
  v_next_round integer := 1;
  v_current_pos integer := null;
  v_item record;
  v_has_item boolean := false;
begin
  if v_caller is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select coalesce(p.is_admin, false) into v_is_admin from public.profiles p where p.id = v_caller;

  if not v_is_admin and not public.caller_can_read_coaching() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select c.* into v_cycle from public.coaching_cycles c where c.id = p_cycle_id;
  if v_cycle.id is null then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  v_owner_id := v_cycle.user_id;
  if v_owner_id <> v_caller and not v_is_admin then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('coaching_review:' || v_owner_id::text || ':' || p_cycle_id::text)
  );

  select coalesce(array_agg(c.item_key), array[]::text[])
    into v_candidate_keys
  from public.coaching_block_review_candidates(v_owner_id, p_cycle_id) c;

  if coalesce(array_length(v_candidate_keys, 1), 0) = 0 then
    return jsonb_build_object(
      'ok', true,
      'cycle_id', p_cycle_id,
      'has_items', false,
      'total_count', 0,
      'position', 0,
      'cycle_round', 1,
      'current_item', null
    );
  end if;

  select s.*
    into v_state
  from public.coaching_block_review_states s
  where s.user_id = v_owner_id
    and s.cycle_id = p_cycle_id;

  if v_state.id is null then
    select coalesce(array_agg(k order by pg_catalog.random()), array[]::text[])
      into v_next_queue
    from unnest(v_candidate_keys) as k;

    v_next_index := 0;
    v_next_key := v_next_queue[1];
    v_next_round := 1;

    insert into public.coaching_block_review_states (
      user_id,
      cycle_id,
      queue,
      current_index,
      current_item_key,
      known_item_keys,
      cycle_round,
      updated_at
    ) values (
      v_owner_id,
      p_cycle_id,
      to_jsonb(v_next_queue),
      v_next_index,
      v_next_key,
      to_jsonb(v_candidate_keys),
      v_next_round,
      pg_catalog.now()
    )
    returning * into v_state;
  else
    select coalesce(array_agg(elem order by ord), array[]::text[])
      into v_existing_queue
    from jsonb_array_elements_text(coalesce(v_state.queue, '[]'::jsonb)) with ordinality as q(elem, ord);

    select coalesce(array_agg(elem), array[]::text[])
      into v_existing_known
    from jsonb_array_elements_text(coalesce(v_state.known_item_keys, '[]'::jsonb)) as k(elem);

    -- Keep only currently valid keys in existing order
    select coalesce(array_agg(elem order by ord), array[]::text[])
      into v_filtered_queue
    from unnest(v_existing_queue) with ordinality as q(elem, ord)
    where elem = any(v_candidate_keys);

    -- Preserve current_item_key position if still valid so reload/restart never swaps the active item
    if v_state.current_item_key is not null and v_state.current_item_key = any(v_filtered_queue) then
      select ord::integer - 1
        into v_current_pos
      from unnest(v_filtered_queue) with ordinality as q(elem, ord)
      where elem = v_state.current_item_key
      limit 1;
    else
      v_current_pos := least(greatest(v_state.current_index, 0), coalesce(array_length(v_filtered_queue, 1), 0));
    end if;

    -- Identify newly unlocked/completed review candidates not yet seen in this block
    select coalesce(array_agg(k), array[]::text[])
      into v_new_keys
    from unnest(v_candidate_keys) as k
    where not (k = any(v_existing_known))
      and not (k = any(v_filtered_queue));

    v_next_round := v_state.cycle_round;

    if coalesce(array_length(v_filtered_queue, 1), 0) = 0
      or v_current_pos >= coalesce(array_length(v_filtered_queue, 1), 0) then
      -- Exhausted or invalidated: build fresh shuffled round from all valid candidates
      select coalesce(array_agg(k order by pg_catalog.random()), array[]::text[])
        into v_next_queue
      from unnest(v_candidate_keys) as k;
      v_next_index := 0;
      v_next_key := v_next_queue[1];
      if coalesce(array_length(v_filtered_queue, 1), 0) > 0 then
        v_next_round := v_state.cycle_round + 1;
      end if;
    elsif coalesce(array_length(v_new_keys, 1), 0) > 0 then
      -- Keep items up through current_index fixed; shuffle new keys into remaining upcoming tail
      select coalesce(array_agg(elem order by ord), array[]::text[])
        into v_head_part
      from unnest(v_filtered_queue) with ordinality as q(elem, ord)
      where ord <= v_current_pos + 1;

      select coalesce(array_agg(elem order by ord), array[]::text[])
        into v_tail_part
      from unnest(v_filtered_queue) with ordinality as q(elem, ord)
      where ord > v_current_pos + 1;

      select coalesce(array_agg(k order by pg_catalog.random()), array[]::text[])
        into v_shuffled_tail
      from unnest(v_tail_part || v_new_keys) as k;

      v_next_queue := v_head_part || v_shuffled_tail;
      v_next_index := v_current_pos;
      v_next_key := v_next_queue[v_next_index + 1];
    else
      v_next_queue := v_filtered_queue;
      v_next_index := v_current_pos;
      v_next_key := v_next_queue[v_next_index + 1];
    end if;

    if to_jsonb(v_next_queue) is distinct from v_state.queue
      or v_next_index is distinct from v_state.current_index
      or v_next_key is distinct from v_state.current_item_key
      or to_jsonb(v_candidate_keys) is distinct from v_state.known_item_keys
      or v_next_round is distinct from v_state.cycle_round then
      update public.coaching_block_review_states
      set
        queue = to_jsonb(v_next_queue),
        current_index = v_next_index,
        current_item_key = v_next_key,
        known_item_keys = to_jsonb(v_candidate_keys),
        cycle_round = v_next_round,
        updated_at = pg_catalog.now()
      where id = v_state.id
      returning * into v_state;
    end if;
  end if;

  select c.*
    into v_item
  from public.coaching_block_review_candidates(v_owner_id, p_cycle_id) c
  where c.item_key = v_state.current_item_key
  limit 1;
  v_has_item := found;

  if not v_has_item then
    return jsonb_build_object(
      'ok', true,
      'cycle_id', p_cycle_id,
      'has_items', false,
      'total_count', 0,
      'position', 0,
      'cycle_round', v_state.cycle_round,
      'current_item', null
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'cycle_id', p_cycle_id,
    'has_items', true,
    'total_count', coalesce(jsonb_array_length(v_state.queue), 0),
    'position', v_state.current_index + 1,
    'cycle_round', v_state.cycle_round,
    'current_item', jsonb_build_object(
      'item_key', v_item.item_key,
      'source_type', v_item.source_type,
      'source_task_id', v_item.source_task_id,
      'slide_id', v_item.slide_id,
      'block_id', v_item.block_id,
      'task_type', v_item.task_type,
      'title', v_item.title,
      'title_en', v_item.title_en,
      'description', v_item.description,
      'description_en', v_item.description_en,
      'target_ref_id', v_item.target_ref_id,
      'launch_config', v_item.launch_config,
      'clear_conditions', v_item.clear_conditions,
      'ear_training_mode', v_item.ear_training_mode,
      'resolved_target_rank', v_item.resolved_target_rank,
      'has_unmastered_source', v_item.has_unmastered_source
    )
  );
end;
$$;

create or replace function public.advance_coaching_review_item(
  p_cycle_id uuid,
  p_expected_item_key text,
  p_action text,
  p_rank text default 'S'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_is_admin boolean := false;
  v_cycle public.coaching_cycles%rowtype;
  v_owner_id uuid;
  v_state public.coaching_block_review_states%rowtype;
  v_item record;
  v_has_item boolean := false;
  v_required_rank text;
  v_goal_set_uuid uuid;
  v_task_row record;
  v_slide_block record;
  v_affected_days uuid[] := array[]::uuid[];
  v_upgraded_steps integer[] := array[]::integer[];
  v_day_id uuid;
  v_day_before_status text;
  v_day_after_status text;
  v_day_number integer;
  v_queue text[] := array[]::text[];
  v_candidate_keys text[] := array[]::text[];
  v_next_queue text[] := array[]::text[];
  v_next_index integer := 0;
  v_next_key text := null;
  v_next_round integer := 1;
  v_fresh_state jsonb;
begin
  if v_caller is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if p_action not in ('clear', 'skip') then
    raise exception 'invalid action' using errcode = '22023';
  end if;

  select coalesce(p.is_admin, false) into v_is_admin from public.profiles p where p.id = v_caller;

  if not v_is_admin and not public.caller_can_read_coaching() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select c.* into v_cycle from public.coaching_cycles c where c.id = p_cycle_id;
  if v_cycle.id is null then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  v_owner_id := v_cycle.user_id;
  if v_owner_id <> v_caller and not v_is_admin then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('coaching_review:' || v_owner_id::text || ':' || p_cycle_id::text)
  );

  select s.*
    into v_state
  from public.coaching_block_review_states s
  where s.user_id = v_owner_id
    and s.cycle_id = p_cycle_id;

  if v_state.id is null then
    v_fresh_state := public.get_or_init_coaching_review_state(p_cycle_id);
    select s.*
      into v_state
    from public.coaching_block_review_states s
    where s.user_id = v_owner_id
      and s.cycle_id = p_cycle_id;
  end if;

  if v_state.id is null or v_state.current_item_key is null then
    return jsonb_build_object(
      'ok', true,
      'advanced', false,
      'state', public.get_or_init_coaching_review_state(p_cycle_id)
    );
  end if;

  -- Idempotency guard: prevent duplicate advances if already moved past expected key
  if v_state.current_item_key is distinct from p_expected_item_key then
    return jsonb_build_object(
      'ok', true,
      'advanced', false,
      'already_advanced', true,
      'state', public.get_or_init_coaching_review_state(p_cycle_id)
    );
  end if;

  select c.*
    into v_item
  from public.coaching_block_review_candidates(v_owner_id, p_cycle_id) c
  where c.item_key = v_state.current_item_key
  limit 1;
  v_has_item := found;

  if p_action = 'clear' and v_has_item then
    -- Enforce target-rank requirements identically to regular coaching task clears
    if not v_is_admin then
      if v_item.task_type = 'training_goal_set' then
        v_goal_set_uuid := public.coaching_try_parse_uuid(
          coalesce(nullif(btrim(coalesce(v_item.launch_config ->> 'goalSetId', '')), ''), v_item.target_ref_id)
        );
        if v_goal_set_uuid is not null
          and not public.training_goal_set_meets_requirements(v_owner_id, v_goal_set_uuid) then
          return jsonb_build_object(
            'ok', false,
            'cleared', false,
            'advanced', false,
            'reason', 'rank_not_met',
            'state', public.get_or_init_coaching_review_state(p_cycle_id)
          );
        end if;
      else
        v_required_rank := public.coaching_resolve_required_rank(
          v_item.task_type,
          v_item.target_ref_id,
          v_item.launch_config,
          v_item.clear_conditions
        );
        if v_required_rank is not null
          and not public.coaching_rank_meets_target(p_rank, v_required_rank) then
          return jsonb_build_object(
            'ok', false,
            'cleared', false,
            'advanced', false,
            'reason', 'rank_not_met',
            'required_rank', v_required_rank,
            'achieved_rank', p_rank,
            'state', public.get_or_init_coaching_review_state(p_cycle_id)
          );
        end if;
      end if;
    end if;

    -- Upgrade all matching unmastered direct day tasks in this block's completed steps
    for v_task_row in
      select t.id, t.day_id
      from public.coaching_day_tasks t
      join public.coaching_days d on d.id = t.day_id
      where d.cycle_id = p_cycle_id
        and d.user_id = v_owner_id
        and d.is_completed is true
        and d.scheduled_date <= public.coaching_user_local_today(v_owner_id)
        and t.user_id = v_owner_id
        and t.task_type = v_item.task_type
        and public.coaching_review_item_key(t.task_type, t.target_ref_id, t.launch_config, t.clear_conditions) = v_item.item_key
        and (t.is_completed is not true or t.clear_source in ('skip', 'partial', 'force'))
    loop
      update public.coaching_day_tasks
      set
        is_completed = true,
        completed_at = coalesce(completed_at, pg_catalog.now()),
        clear_source = 'play',
        best_rank = coalesce(nullif(btrim(p_rank), ''), best_rank),
        updated_at = pg_catalog.now()
      where id = v_task_row.id;

      if not (v_task_row.day_id = any(v_affected_days)) then
        v_affected_days := array_append(v_affected_days, v_task_row.day_id);
      end if;
    end loop;

    -- Upgrade all matching slide-embedded game tasks appearing in this block's completed steps
    for v_slide_block in
      select
        t.id as coaching_task_id,
        t.day_id,
        s.id as slide_id,
        btrim(coalesce(b.elem ->> 'id', '')) as block_id
      from public.coaching_day_tasks t
      join public.coaching_days d on d.id = t.day_id
      join public.coaching_slides s on s.id = t.slide_id and s.is_published is true
      cross join lateral jsonb_array_elements(coalesce(s.blocks, '[]'::jsonb)) as b(elem)
      where d.cycle_id = p_cycle_id
        and d.user_id = v_owner_id
        and d.is_completed is true
        and d.scheduled_date <= public.coaching_user_local_today(v_owner_id)
        and t.user_id = v_owner_id
        and t.task_type = 'slide'
        and b.elem ->> 'type' = 'game_task'
        and nullif(btrim(coalesce(b.elem ->> 'id', '')), '') is not null
        and public.coaching_review_item_key(
          btrim(coalesce(b.elem ->> 'task_type', '')),
          nullif(btrim(coalesce(b.elem ->> 'target_ref_id', '')), ''),
          coalesce(b.elem -> 'launch_config', '{}'::jsonb),
          coalesce(b.elem -> 'clear_conditions', '{}'::jsonb)
        ) = v_item.item_key
    loop
      -- Task-scoped embedded progress -> 'play'
      insert into public.coaching_slide_embedded_task_progress (
        user_id, slide_id, block_id, coaching_task_id, is_completed, completed_at, clear_source, best_rank, updated_at
      ) values (
        v_owner_id, v_slide_block.slide_id, v_slide_block.block_id, v_slide_block.coaching_task_id, true, pg_catalog.now(), 'play', nullif(btrim(p_rank), ''), pg_catalog.now()
      )
      on conflict (user_id, slide_id, block_id, coaching_task_id) where coaching_task_id is not null
      do update set
        is_completed = true,
        clear_source = 'play',
        best_rank = coalesce(excluded.best_rank, public.coaching_slide_embedded_task_progress.best_rank),
        updated_at = pg_catalog.now();

      -- Slide-level embedded progress -> 'play'
      insert into public.coaching_slide_embedded_task_progress (
        user_id, slide_id, block_id, coaching_task_id, is_completed, completed_at, clear_source, best_rank, updated_at
      ) values (
        v_owner_id, v_slide_block.slide_id, v_slide_block.block_id, null, true, pg_catalog.now(), 'play', nullif(btrim(p_rank), ''), pg_catalog.now()
      )
      on conflict (user_id, slide_id, block_id) where coaching_task_id is null
      do update set
        is_completed = true,
        clear_source = 'play',
        best_rank = coalesce(excluded.best_rank, public.coaching_slide_embedded_task_progress.best_rank),
        updated_at = pg_catalog.now();

      if not (v_slide_block.day_id = any(v_affected_days)) then
        v_affected_days := array_append(v_affected_days, v_slide_block.day_id);
      end if;

      select d.completion_status, d.day_number
        into v_day_before_status, v_day_number
      from public.coaching_days d
      where d.id = v_slide_block.day_id;

      perform public.coaching_refresh_slide_completion(v_owner_id, v_slide_block.slide_id);

      select d.completion_status
        into v_day_after_status
      from public.coaching_days d
      where d.id = v_slide_block.day_id;

      if v_day_before_status = 'partial' and v_day_after_status = 'full' and not (v_day_number = any(v_upgraded_steps)) then
        v_upgraded_steps := array_append(v_upgraded_steps, v_day_number);
      end if;
    end loop;

    -- Refresh affected days & detect partial -> full upgrades
    foreach v_day_id in array v_affected_days loop
      select d.completion_status, d.day_number
        into v_day_before_status, v_day_number
      from public.coaching_days d
      where d.id = v_day_id;

      perform public.coaching_refresh_day_completion(v_day_id);

      select d.completion_status
        into v_day_after_status
      from public.coaching_days d
      where d.id = v_day_id;

      if v_day_before_status = 'partial' and v_day_after_status = 'full' and not (v_day_number = any(v_upgraded_steps)) then
        v_upgraded_steps := array_append(v_upgraded_steps, v_day_number);
      end if;
    end loop;
  end if;

  -- Advance queue pointer (for both 'clear' and 'skip'; skip never modifies source tasks)
  select coalesce(array_agg(elem order by ord), array[]::text[])
    into v_queue
  from jsonb_array_elements_text(coalesce(v_state.queue, '[]'::jsonb)) with ordinality as q(elem, ord);

  select coalesce(array_agg(c.item_key), array[]::text[])
    into v_candidate_keys
  from public.coaching_block_review_candidates(v_owner_id, p_cycle_id) c;

  v_next_index := v_state.current_index + 1;
  v_next_round := v_state.cycle_round;

  -- Skip over any deleted/invalidated keys remaining in the current queue
  while v_next_index < coalesce(array_length(v_queue, 1), 0)
    and not (v_queue[v_next_index + 1] = any(v_candidate_keys)) loop
    v_next_index := v_next_index + 1;
  end loop;

  if v_next_index < coalesce(array_length(v_queue, 1), 0) then
    v_next_queue := v_queue;
    v_next_key := v_queue[v_next_index + 1];
  elsif coalesce(array_length(v_candidate_keys, 1), 0) > 0 then
    -- Completed the round (or next item removed): start a new randomized round endlessly
    select coalesce(array_agg(k order by pg_catalog.random()), array[]::text[])
      into v_next_queue
    from unnest(v_candidate_keys) as k;

    -- Avoid repeating the exact same item back-to-back across round boundary when 2+ items exist
    if array_length(v_next_queue, 1) > 1 and v_next_queue[1] = p_expected_item_key then
      v_next_queue := v_next_queue[2:array_length(v_next_queue, 1)] || array[v_next_queue[1]];
    end if;

    v_next_index := 0;
    v_next_key := v_next_queue[1];
    v_next_round := v_state.cycle_round + 1;
  else
    v_next_queue := array[]::text[];
    v_next_index := 0;
    v_next_key := null;
  end if;

  update public.coaching_block_review_states
  set
    queue = to_jsonb(v_next_queue),
    current_index = v_next_index,
    current_item_key = v_next_key,
    known_item_keys = to_jsonb(v_candidate_keys),
    cycle_round = v_next_round,
    updated_at = pg_catalog.now()
  where id = v_state.id;

  v_fresh_state := public.get_or_init_coaching_review_state(p_cycle_id);

  return jsonb_build_object(
    'ok', true,
    'advanced', true,
    'action', p_action,
    'upgraded_step_numbers', to_jsonb(v_upgraded_steps),
    'state', v_fresh_state
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Function execution permissions (least privilege)
-- ---------------------------------------------------------------------------

-- Internal helpers: service_role only
revoke all on function public.coaching_slide_embedded_task_status(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.coaching_slide_embedded_task_status(uuid, uuid, uuid) to service_role;

revoke all on function public.coaching_refresh_day_completion(uuid) from public, anon, authenticated;
grant execute on function public.coaching_refresh_day_completion(uuid) to service_role;

revoke all on function public.coaching_refresh_slide_completion(uuid, uuid) from public, anon, authenticated;
grant execute on function public.coaching_refresh_slide_completion(uuid, uuid) to service_role;

revoke all on function public.coaching_internal_complete_day_task(uuid, uuid, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.coaching_internal_complete_day_task(uuid, uuid, text, jsonb, text) to service_role;

revoke all on function public.coaching_review_item_key(text, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.coaching_review_item_key(text, text, jsonb, jsonb) to service_role;

revoke all on function public.coaching_block_review_candidates(uuid, uuid) from public, anon, authenticated;
grant execute on function public.coaching_block_review_candidates(uuid, uuid) to service_role;

-- Client-facing RPCs: authenticated + service_role
revoke all on function public.skip_coaching_day_task(uuid) from public, anon;
grant execute on function public.skip_coaching_day_task(uuid) to authenticated, service_role;

revoke all on function public.skip_coaching_slide_embedded_task(uuid, text, uuid) from public, anon;
grant execute on function public.skip_coaching_slide_embedded_task(uuid, text, uuid) to authenticated, service_role;

revoke all on function public.get_or_init_coaching_review_state(uuid) from public, anon;
grant execute on function public.get_or_init_coaching_review_state(uuid) to authenticated, service_role;

revoke all on function public.advance_coaching_review_item(uuid, text, text, text) from public, anon;
grant execute on function public.advance_coaching_review_item(uuid, text, text, text) to authenticated, service_role;
