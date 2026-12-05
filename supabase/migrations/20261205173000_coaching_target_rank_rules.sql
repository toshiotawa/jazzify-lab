-- Coaching target-rank rules:
-- - Phrase Defense (`defense`), OSMD / non-precision ear training, and other non-ranked modes: NO target rank required.
-- - Precision (`ear_training` with `ear_training_stages.mode = 'chord_precision'`): target rank required (S/A/B/C; default B).
-- - Training (`training`, `training_goal_set`): target rank required (training: SS..F default C; goal set: per-item target_rank).
-- Also enriches slide `game_task` blocks with `ear_training_mode` and `resolved_target_rank` so cards on Web & iOS stay in sync.

create or replace function public.coaching_rank_score(p_rank text)
returns integer
language sql
immutable
as $$
  select case upper(btrim(coalesce(p_rank, '')))
    when 'SS' then 7
    when 'S' then 6
    when 'A' then 5
    when 'B' then 4
    when 'C' then 3
    when 'D' then 2
    when 'E' then 1
    when 'F' then 0
    else null
  end;
$$;

create or replace function public.coaching_rank_meets_target(
  p_achieved_rank text,
  p_required_rank text
)
returns boolean
language plpgsql
immutable
as $$
declare
  v_req integer;
  v_ach integer;
begin
  if nullif(btrim(coalesce(p_required_rank, '')), '') is null then
    return true;
  end if;
  v_req := public.coaching_rank_score(p_required_rank);
  if v_req is null then
    return true;
  end if;
  v_ach := public.coaching_rank_score(p_achieved_rank);
  if v_ach is null then
    return false;
  end if;
  return v_ach >= v_req;
end;
$$;

create or replace function public.coaching_try_parse_uuid(p_raw text)
returns uuid
language plpgsql
immutable
as $$
declare
  v_trimmed text := btrim(coalesce(p_raw, ''));
begin
  if v_trimmed ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return v_trimmed::uuid;
  end if;
  return null;
end;
$$;

create or replace function public.coaching_resolve_ear_training_mode(
  p_target_ref_id text,
  p_launch_config jsonb
)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_stage_uuid uuid;
  v_mode text;
begin
  v_stage_uuid := public.coaching_try_parse_uuid(
    coalesce(nullif(btrim(coalesce(p_launch_config ->> 'stageId', '')), ''), p_target_ref_id)
  );
  if v_stage_uuid is not null then
    select s.mode into v_mode
    from public.ear_training_stages s
    where s.id = v_stage_uuid;
    if v_mode is not null then
      return v_mode;
    end if;
  end if;

  return nullif(
    btrim(coalesce(p_launch_config ->> 'earTrainingMode', p_launch_config ->> 'mode', '')),
    ''
  );
end;
$$;

create or replace function public.coaching_resolve_goal_set_rank_summary(
  p_target_ref_id text,
  p_launch_config jsonb,
  p_clear_conditions jsonb
)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_goal_set_uuid uuid;
  v_min_rank text;
  v_max_rank text;
  v_explicit text;
begin
  v_goal_set_uuid := public.coaching_try_parse_uuid(
    coalesce(nullif(btrim(coalesce(p_launch_config ->> 'goalSetId', '')), ''), p_target_ref_id)
  );
  if v_goal_set_uuid is not null then
    select
      (array_agg(upper(btrim(gi.target_rank)) order by public.coaching_rank_score(gi.target_rank) asc nulls last))[1],
      (array_agg(upper(btrim(gi.target_rank)) order by public.coaching_rank_score(gi.target_rank) desc nulls last))[1]
      into v_min_rank, v_max_rank
    from public.training_goal_set_items gi
    where gi.goal_set_id = v_goal_set_uuid
      and public.coaching_rank_score(gi.target_rank) is not null;

    if v_min_rank is not null and v_max_rank is not null then
      if v_min_rank = v_max_rank then
        return v_min_rank;
      end if;
      return v_min_rank || '〜' || v_max_rank;
    end if;
  end if;

  v_explicit := upper(btrim(coalesce(p_clear_conditions ->> 'rank', '')));
  if public.coaching_rank_score(v_explicit) is not null then
    return v_explicit;
  end if;
  return null;
end;
$$;

create or replace function public.coaching_resolve_required_rank(
  p_task_type text,
  p_target_ref_id text,
  p_launch_config jsonb,
  p_clear_conditions jsonb
)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_raw_rank text := upper(btrim(coalesce(p_clear_conditions ->> 'rank', '')));
  v_mode text;
begin
  if p_task_type = 'training' then
    if v_raw_rank in ('SS', 'S', 'A', 'B', 'C', 'D', 'E', 'F') then
      return v_raw_rank;
    end if;
    return 'C';
  end if;

  if p_task_type = 'ear_training' then
    v_mode := public.coaching_resolve_ear_training_mode(p_target_ref_id, p_launch_config);
    if v_mode = 'chord_precision' then
      if v_raw_rank in ('S', 'A', 'B', 'C') then
        return v_raw_rank;
      end if;
      return 'B';
    end if;
    -- OSMD and other ear_training modes have no target rank
    return null;
  end if;

  -- Phrase Defense (`defense`) and all other modes have no target rank
  return null;
end;
$$;

-- Enforce target-rank requirements in record_coaching_day_task_clear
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

  return public.coaching_internal_complete_day_task(v_task.user_id, p_task_id, p_rank, p_metadata);
end;
$$;

-- Enforce target-rank requirements in record_coaching_slide_embedded_task_clear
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
  v_embedded_required integer := 0;
  v_embedded_satisfied boolean := true;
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
      user_id, slide_id, block_id, coaching_task_id, is_completed, completed_at, best_rank, updated_at
    ) values (
      v_caller, p_slide_id, v_block_id, p_coaching_task_id, true, pg_catalog.now(), nullif(btrim(p_rank), ''), pg_catalog.now()
    )
    on conflict (user_id, slide_id, block_id, coaching_task_id) where coaching_task_id is not null
    do update set
      is_completed = true,
      completed_at = coalesce(public.coaching_slide_embedded_task_progress.completed_at, pg_catalog.now()),
      best_rank = coalesce(excluded.best_rank, public.coaching_slide_embedded_task_progress.best_rank),
      updated_at = pg_catalog.now();
  else
    insert into public.coaching_slide_embedded_task_progress (
      user_id, slide_id, block_id, coaching_task_id, is_completed, completed_at, best_rank, updated_at
    ) values (
      v_caller, p_slide_id, v_block_id, null, true, pg_catalog.now(), nullif(btrim(p_rank), ''), pg_catalog.now()
    )
    on conflict (user_id, slide_id, block_id) where coaching_task_id is null
    do update set
      is_completed = true,
      completed_at = coalesce(public.coaching_slide_embedded_task_progress.completed_at, pg_catalog.now()),
      best_rank = coalesce(excluded.best_rank, public.coaching_slide_embedded_task_progress.best_rank),
      updated_at = pg_catalog.now();
  end if;

  select st.total_count, st.completed_count, st.required_count, st.is_satisfied
    into v_embedded_total, v_embedded_done, v_embedded_required, v_embedded_satisfied
  from public.coaching_slide_embedded_task_status(v_caller, p_slide_id, p_coaching_task_id) st;

  return jsonb_build_object(
    'ok', true,
    'slide_id', p_slide_id,
    'block_id', v_block_id,
    'embedded_tasks_total_count', coalesce(v_embedded_total, 0),
    'embedded_tasks_completed_count', coalesce(v_embedded_done, 0),
    'embedded_tasks_effective_required_count', coalesce(v_embedded_required, 0),
    'embedded_tasks_satisfied', coalesce(v_embedded_satisfied, true),
    'remaining_embedded_count', greatest(coalesce(v_embedded_required, 0) - coalesce(v_embedded_done, 0), 0)
  );
end;
$$;

-- Enrich game_task blocks in fetch_coaching_slide_detail with ear_training_mode & resolved_target_rank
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
  v_submission_count integer := 0;
  v_latest_submitted_at timestamptz := null;
  v_answered_in_context boolean := false;
  v_quiz_attempted_in_context boolean := false;
  v_task_ok boolean := false;
  v_embedded_total integer := 0;
  v_embedded_done integer := 0;
  v_embedded_required integer := 0;
  v_embedded_satisfied boolean := true;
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

  select coalesce(jsonb_agg(p.block_id), '[]'::jsonb)
    into v_completed_embedded
  from public.coaching_slide_embedded_task_progress p
  where p.user_id = v_caller
    and p.slide_id = p_slide_id
    and p.is_completed is true
    and (
      (p_coaching_task_id is null and p.coaching_task_id is null)
      or (p_coaching_task_id is not null and p.coaching_task_id = p_coaching_task_id)
    );

  select st.total_count, st.completed_count, st.required_count, st.is_satisfied
    into v_embedded_total, v_embedded_done, v_embedded_required, v_embedded_satisfied
  from public.coaching_slide_embedded_task_status(v_caller, p_slide_id, p_coaching_task_id) st;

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
    'embedded_tasks_required_count', v_slide.embedded_tasks_required_count,
    'embedded_tasks_total_count', coalesce(v_embedded_total, 0),
    'embedded_tasks_completed_count', coalesce(v_embedded_done, 0),
    'embedded_tasks_effective_required_count', coalesce(v_embedded_required, 0),
    'embedded_tasks_satisfied', coalesce(v_embedded_satisfied, true),
    'questionnaire_submission_count', v_submission_count,
    'questionnaire_answered_in_context', v_answered_in_context,
    'quiz_attempted_in_context', v_quiz_attempted_in_context,
    'latest_questionnaire_submitted_at', v_latest_submitted_at
  );
end;
$$;

-- Restrict internal helpers to service_role only
revoke all on function public.coaching_rank_score(text) from public, anon, authenticated;
grant execute on function public.coaching_rank_score(text) to service_role;

revoke all on function public.coaching_rank_meets_target(text, text) from public, anon, authenticated;
grant execute on function public.coaching_rank_meets_target(text, text) to service_role;

revoke all on function public.coaching_try_parse_uuid(text) from public, anon, authenticated;
grant execute on function public.coaching_try_parse_uuid(text) to service_role;

revoke all on function public.coaching_resolve_ear_training_mode(text, jsonb) from public, anon, authenticated;
grant execute on function public.coaching_resolve_ear_training_mode(text, jsonb) to service_role;

revoke all on function public.coaching_resolve_goal_set_rank_summary(text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.coaching_resolve_goal_set_rank_summary(text, jsonb, jsonb) to service_role;

revoke all on function public.coaching_resolve_required_rank(text, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.coaching_resolve_required_rank(text, text, jsonb, jsonb) to service_role;
