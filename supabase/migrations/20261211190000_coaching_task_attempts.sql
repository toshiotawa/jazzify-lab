-- Coaching task attempts log (failures, game-overs, rank_not_met)
-- Additive-only migration: preserves 100% compatibility with existing iOS 1.5.x and current Web clients.

-- ---------------------------------------------------------------------------
-- 1. Table, constraints, indexes, RLS, grants
-- ---------------------------------------------------------------------------

create table if not exists public.coaching_task_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  scope text not null check (scope in ('day_task', 'slide_embedded', 'review_item')),
  coaching_task_id uuid references public.coaching_day_tasks (id) on delete cascade,
  slide_id uuid references public.coaching_slides (id) on delete cascade,
  block_id text,
  cycle_id uuid references public.coaching_cycles (id) on delete cascade,
  review_item_key text,
  task_type text not null,
  outcome text not null check (outcome in ('cleared', 'condition_failed', 'game_over', 'abandoned')),
  achieved_rank text,
  required_rank text,
  score integer,
  metrics jsonb not null default '{}'::jsonb check (jsonb_typeof(metrics) = 'object'),
  created_at timestamptz not null default pg_catalog.now(),
  constraint coaching_task_attempts_scope_target_check check (
    (scope = 'day_task' and coaching_task_id is not null)
    or (scope = 'slide_embedded' and slide_id is not null and nullif(btrim(coalesce(block_id, '')), '') is not null)
    or (scope = 'review_item' and cycle_id is not null and nullif(btrim(coalesce(review_item_key, '')), '') is not null)
  )
);

create index if not exists coaching_task_attempts_user_created_idx
  on public.coaching_task_attempts (user_id, created_at desc);

create index if not exists coaching_task_attempts_task_created_idx
  on public.coaching_task_attempts (coaching_task_id, created_at desc)
  where coaching_task_id is not null;

create index if not exists coaching_task_attempts_slide_block_created_idx
  on public.coaching_task_attempts (user_id, slide_id, block_id, created_at desc)
  where slide_id is not null;

create index if not exists coaching_task_attempts_cycle_item_created_idx
  on public.coaching_task_attempts (user_id, cycle_id, review_item_key, created_at desc)
  where cycle_id is not null;

alter table public.coaching_task_attempts enable row level security;

drop policy if exists coaching_task_attempts_owner_read on public.coaching_task_attempts;
create policy coaching_task_attempts_owner_read on public.coaching_task_attempts
  for select to authenticated using (
    user_id = (select auth.uid())
    or exists (
      select 1
      from public.profiles p
      where p.id = (select auth.uid())
        and p.is_admin is true
    )
  );

revoke all on public.coaching_task_attempts from public, anon, authenticated;
grant select on public.coaching_task_attempts to authenticated;
grant all on public.coaching_task_attempts to service_role;

-- ---------------------------------------------------------------------------
-- 2. New RPC: public.record_coaching_task_attempt
-- ---------------------------------------------------------------------------

create or replace function public.record_coaching_task_attempt(
  p_scope text,
  p_coaching_task_id uuid default null,
  p_slide_id uuid default null,
  p_block_id text default null,
  p_cycle_id uuid default null,
  p_review_item_key text default null,
  p_task_type text default null,
  p_outcome text default 'game_over',
  p_achieved_rank text default null,
  p_score integer default null,
  p_metrics jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_is_admin boolean := false;
  v_scope text := btrim(coalesce(p_scope, ''));
  v_outcome text := btrim(coalesce(p_outcome, ''));
  v_block_id text := btrim(coalesce(p_block_id, ''));
  v_review_key text := btrim(coalesce(p_review_item_key, ''));
  v_achieved_rank text := nullif(btrim(coalesce(p_achieved_rank, '')), '');
  v_metrics jsonb := '{}'::jsonb;
  v_owner_id uuid;
  v_task public.coaching_day_tasks%rowtype;
  v_slide public.coaching_slides%rowtype;
  v_course_published boolean := false;
  v_block jsonb := null;
  v_block_task_type text;
  v_block_target_ref text;
  v_block_launch jsonb;
  v_block_clear jsonb;
  v_cycle public.coaching_cycles%rowtype;
  v_review_item record;
  v_resolved_task_type text;
  v_required_rank text := null;
  v_store_task_id uuid := null;
  v_store_slide_id uuid := null;
  v_store_block_id text := null;
  v_store_cycle_id uuid := null;
  v_store_review_key text := null;
  v_attempt_id uuid;
begin
  if v_caller is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select coalesce(p.is_admin, false)
    into v_is_admin
  from public.profiles p
  where p.id = v_caller;

  if not v_is_admin and not public.caller_can_read_coaching() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if v_scope not in ('day_task', 'slide_embedded', 'review_item') then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  if v_outcome not in ('cleared', 'condition_failed', 'game_over', 'abandoned') then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  if v_achieved_rank is not null and pg_catalog.char_length(v_achieved_rank) > 32 then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  if p_metrics is null then
    v_metrics := '{}'::jsonb;
  elsif jsonb_typeof(p_metrics) <> 'object' then
    raise exception 'invalid request' using errcode = '22023';
  elsif pg_catalog.octet_length(p_metrics::text) > 16384 then
    raise exception 'metrics payload too large' using errcode = '22023';
  else
    v_metrics := p_metrics;
  end if;

  if v_scope = 'day_task' then
    if p_coaching_task_id is null then
      raise exception 'invalid request' using errcode = '22023';
    end if;

    select t.*
      into v_task
    from public.coaching_day_tasks t
    where t.id = p_coaching_task_id;

    if v_task.id is null then
      raise exception 'invalid request' using errcode = '22023';
    end if;

    if v_task.user_id <> v_caller and not v_is_admin then
      raise exception 'not allowed' using errcode = '42501';
    end if;

    v_owner_id := v_task.user_id;
    v_store_task_id := v_task.id;
    v_resolved_task_type := v_task.task_type;

    if v_task.task_type = 'training_goal_set' then
      v_required_rank := public.coaching_resolve_goal_set_rank_summary(
        v_task.target_ref_id,
        v_task.launch_config,
        v_task.clear_conditions
      );
    else
      v_required_rank := public.coaching_resolve_required_rank(
        v_task.task_type,
        v_task.target_ref_id,
        v_task.launch_config,
        v_task.clear_conditions
      );
      if v_required_rank is null then
        v_required_rank := nullif(upper(btrim(coalesce(v_task.clear_conditions ->> 'rank', ''))), '');
      end if;
    end if;

  elsif v_scope = 'slide_embedded' then
    if p_slide_id is null or v_block_id = '' then
      raise exception 'invalid request' using errcode = '22023';
    end if;

    if not public.coaching_can_access_slide(v_caller, p_slide_id, p_coaching_task_id) then
      raise exception 'not allowed' using errcode = '42501';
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

    select elem
      into v_block
    from jsonb_array_elements(coalesce(v_slide.blocks, '[]'::jsonb)) as elem
    where elem ->> 'type' = 'game_task'
      and btrim(coalesce(elem ->> 'id', '')) = v_block_id
    limit 1;

    if v_block is null then
      raise exception 'invalid request' using errcode = '22023';
    end if;

    if p_coaching_task_id is not null then
      select t.*
        into v_task
      from public.coaching_day_tasks t
      where t.id = p_coaching_task_id;

      if v_task.id is null
        or (v_task.user_id <> v_caller and not v_is_admin)
        or v_task.slide_id is distinct from p_slide_id then
        raise exception 'invalid request' using errcode = '22023';
      end if;

      v_store_task_id := v_task.id;
    end if;

    v_owner_id := coalesce(v_task.user_id, v_caller);
    v_store_slide_id := p_slide_id;
    v_store_block_id := v_block_id;

    v_block_task_type := btrim(coalesce(v_block ->> 'task_type', ''));
    v_block_target_ref := nullif(btrim(coalesce(v_block ->> 'target_ref_id', '')), '');
    v_block_launch := coalesce(v_block -> 'launch_config', '{}'::jsonb);
    v_block_clear := coalesce(v_block -> 'clear_conditions', '{}'::jsonb);

    v_resolved_task_type := coalesce(
      nullif(v_block_task_type, ''),
      nullif(btrim(coalesce(p_task_type, '')), ''),
      'unknown'
    );

    if v_block_task_type = 'training_goal_set' then
      v_required_rank := public.coaching_resolve_goal_set_rank_summary(
        v_block_target_ref,
        v_block_launch,
        v_block_clear
      );
    else
      v_required_rank := public.coaching_resolve_required_rank(
        v_block_task_type,
        v_block_target_ref,
        v_block_launch,
        v_block_clear
      );
      if v_required_rank is null then
        v_required_rank := nullif(upper(btrim(coalesce(v_block_clear ->> 'rank', ''))), '');
      end if;
    end if;

  else
    -- v_scope = 'review_item'
    if p_cycle_id is null or v_review_key = '' or pg_catalog.char_length(v_review_key) > 512 then
      raise exception 'invalid request' using errcode = '22023';
    end if;

    select c.*
      into v_cycle
    from public.coaching_cycles c
    where c.id = p_cycle_id;

    if v_cycle.id is null then
      raise exception 'invalid request' using errcode = '22023';
    end if;

    if v_cycle.user_id <> v_caller and not v_is_admin then
      raise exception 'not allowed' using errcode = '42501';
    end if;

    v_owner_id := v_cycle.user_id;
    v_store_cycle_id := v_cycle.id;
    v_store_review_key := v_review_key;

    select c.task_type, c.target_ref_id, c.launch_config, c.clear_conditions
      into v_review_item
    from public.coaching_block_review_candidates(v_owner_id, p_cycle_id) c
    where c.item_key = v_review_key
    limit 1;

    v_resolved_task_type := coalesce(
      nullif(btrim(coalesce(v_review_item.task_type, '')), ''),
      nullif(btrim(coalesce(p_task_type, '')), ''),
      'unknown'
    );

    if v_review_item.task_type is not null then
      if v_review_item.task_type = 'training_goal_set' then
        v_required_rank := public.coaching_resolve_goal_set_rank_summary(
          v_review_item.target_ref_id,
          v_review_item.launch_config,
          v_review_item.clear_conditions
        );
      else
        v_required_rank := public.coaching_resolve_required_rank(
          v_review_item.task_type,
          v_review_item.target_ref_id,
          v_review_item.launch_config,
          v_review_item.clear_conditions
        );
        if v_required_rank is null then
          v_required_rank := nullif(upper(btrim(coalesce(v_review_item.clear_conditions ->> 'rank', ''))), '');
        end if;
      end if;
    end if;
  end if;

  if pg_catalog.char_length(coalesce(v_resolved_task_type, '')) > 64 then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  insert into public.coaching_task_attempts (
    user_id,
    scope,
    coaching_task_id,
    slide_id,
    block_id,
    cycle_id,
    review_item_key,
    task_type,
    outcome,
    achieved_rank,
    required_rank,
    score,
    metrics
  ) values (
    v_owner_id,
    v_scope,
    v_store_task_id,
    v_store_slide_id,
    v_store_block_id,
    v_store_cycle_id,
    v_store_review_key,
    v_resolved_task_type,
    v_outcome,
    v_achieved_rank,
    v_required_rank,
    p_score,
    v_metrics
  )
  returning id into v_attempt_id;

  return jsonb_build_object(
    'ok', true,
    'attempt_id', v_attempt_id
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Existing clear RPCs: record condition_failed on rank_not_met
--    Copied verbatim from 20261208213000_coaching_step_progression_and_review.sql
--    with minimal diff in rank_not_met branches only (100% signature/return compat).
-- ---------------------------------------------------------------------------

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
        -- [DIFF 1-a] Record rank_not_met attempt (compat for older clients / drift)
        -- Logging must never break the legacy rank_not_met response.
        begin
          insert into public.coaching_task_attempts (
            user_id, scope, coaching_task_id, task_type, outcome, achieved_rank, required_rank, metrics
          ) values (
            v_task.user_id,
            'day_task',
            p_task_id,
            v_task.task_type,
            'condition_failed',
            nullif(btrim(coalesce(p_rank, '')), ''),
            public.coaching_resolve_goal_set_rank_summary(v_task.target_ref_id, v_task.launch_config, v_task.clear_conditions),
            jsonb_build_object('source', 'clear_rpc_rank_not_met')
          );
        exception when others then
          null;
        end;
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
        -- [DIFF 1-b] Record rank_not_met attempt (compat for older clients / drift)
        -- Logging must never break the legacy rank_not_met response.
        begin
          insert into public.coaching_task_attempts (
            user_id, scope, coaching_task_id, task_type, outcome, achieved_rank, required_rank, metrics
          ) values (
            v_task.user_id,
            'day_task',
            p_task_id,
            v_task.task_type,
            'condition_failed',
            nullif(btrim(coalesce(p_rank, '')), ''),
            v_required_rank,
            jsonb_build_object('source', 'clear_rpc_rank_not_met')
          );
        exception when others then
          null;
        end;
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
        -- [DIFF 2-a] Record rank_not_met attempt (compat for older clients / drift)
        -- Logging must never break the legacy rank_not_met response.
        begin
          insert into public.coaching_task_attempts (
            user_id, scope, coaching_task_id, slide_id, block_id, task_type, outcome, achieved_rank, required_rank, metrics
          ) values (
            v_caller,
            'slide_embedded',
            p_coaching_task_id,
            p_slide_id,
            v_block_id,
            coalesce(nullif(v_block_task_type, ''), 'training_goal_set'),
            'condition_failed',
            nullif(btrim(coalesce(p_rank, '')), ''),
            public.coaching_resolve_goal_set_rank_summary(v_block_target_ref, v_block_launch, v_block_clear),
            jsonb_build_object('source', 'clear_rpc_rank_not_met')
          );
        exception when others then
          null;
        end;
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
        -- [DIFF 2-b] Record rank_not_met attempt (compat for older clients / drift)
        -- Logging must never break the legacy rank_not_met response.
        begin
          insert into public.coaching_task_attempts (
            user_id, scope, coaching_task_id, slide_id, block_id, task_type, outcome, achieved_rank, required_rank, metrics
          ) values (
            v_caller,
            'slide_embedded',
            p_coaching_task_id,
            p_slide_id,
            v_block_id,
            coalesce(nullif(v_block_task_type, ''), 'unknown'),
            'condition_failed',
            nullif(btrim(coalesce(p_rank, '')), ''),
            v_required_rank,
            jsonb_build_object('source', 'clear_rpc_rank_not_met')
          );
        exception when others then
          null;
        end;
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

-- ---------------------------------------------------------------------------
-- 4. Function execution permissions (matching 20261208213000 style)
-- ---------------------------------------------------------------------------

revoke all on function public.record_coaching_task_attempt(text, uuid, uuid, text, uuid, text, text, text, text, integer, jsonb) from public, anon;
grant execute on function public.record_coaching_task_attempt(text, uuid, uuid, text, uuid, text, text, text, text, integer, jsonb) to authenticated, service_role;

revoke all on function public.record_coaching_day_task_clear(uuid, text, jsonb) from public, anon;
grant execute on function public.record_coaching_day_task_clear(uuid, text, jsonb) to authenticated, service_role;

revoke all on function public.record_coaching_slide_embedded_task_clear(uuid, text, uuid, text) from public, anon;
grant execute on function public.record_coaching_slide_embedded_task_clear(uuid, text, uuid, text) to authenticated, service_role;
