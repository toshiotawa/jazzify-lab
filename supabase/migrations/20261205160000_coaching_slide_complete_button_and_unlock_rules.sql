-- Coaching slides refinement:
-- 1. Replace per-block required flag with slide-level embedded_tasks_required_count (NULL = all, 0 = optional, N = at least N)
-- 2. Add explicit complete_coaching_slide RPC for the dedicated slide completion button
-- 3. Enforce strict sequential slide-tab unlocks for uncleared slides while allowing:
--    - practice-plan task links to open any assigned slide (e.g. #4 or #50) regardless of prior clears
--    - any already-cleared slide to be reviewed from the Slides tab even if prior slides remain uncleared

-- ---------------------------------------------------------------------------
-- 1. Slide-level required game task count
-- ---------------------------------------------------------------------------

alter table public.coaching_slides
  add column if not exists embedded_tasks_required_count integer
  check (embedded_tasks_required_count is null or embedded_tasks_required_count >= 0);

-- ---------------------------------------------------------------------------
-- 2. Embedded game task progress helper (all or N)
-- ---------------------------------------------------------------------------

create or replace function public.coaching_slide_embedded_task_status(
  p_user_id uuid,
  p_slide_id uuid,
  p_coaching_task_id uuid default null
)
returns table (
  total_count integer,
  completed_count integer,
  required_count integer,
  is_satisfied boolean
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
  done_blocks as (
    select distinct p.block_id
    from public.coaching_slide_embedded_task_progress p
    join game_blocks gb on gb.block_id = p.block_id
    where p.user_id = p_user_id
      and p.slide_id = p_slide_id
      and p.is_completed is true
      and (
        (p_coaching_task_id is null and p.coaching_task_id is null)
        or (p_coaching_task_id is not null and p.coaching_task_id = p_coaching_task_id)
      )
  ),
  counts as (
    select
      (select count(*)::integer from game_blocks) as total_cnt,
      (select count(*)::integer from done_blocks) as done_cnt,
      (select sc.embedded_tasks_required_count from slide_cfg sc limit 1) as raw_req
  )
  select
    c.total_cnt as total_count,
    c.done_cnt as completed_count,
    case
      when c.total_cnt = 0 then 0
      when c.raw_req is null then c.total_cnt
      else least(c.raw_req, c.total_cnt)
    end as required_count,
    c.done_cnt >= (
      case
        when c.total_cnt = 0 then 0
        when c.raw_req is null then c.total_cnt
        else least(c.raw_req, c.total_cnt)
      end
    ) as is_satisfied
  from counts c;
$$;

revoke all on function public.coaching_slide_embedded_task_status(uuid, uuid, uuid) from public;
grant execute on function public.coaching_slide_embedded_task_status(uuid, uuid, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Strict slide-tab unlock rule vs practice-plan direct access
-- ---------------------------------------------------------------------------

create or replace function public.coaching_slide_is_unlocked_for_user(
  p_user_id uuid,
  p_slide_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_slide public.coaching_slides%rowtype;
  v_course_slug text;
  v_is_admin boolean := false;
  v_is_cleared boolean := false;
  v_max_order integer := 0;
  v_direct_unlocked boolean := false;
  v_prev_cleared boolean := true;
begin
  select s.* into v_slide
  from public.coaching_slides s
  where s.id = p_slide_id and s.is_published is true;

  if v_slide.id is null then
    return false;
  end if;

  select coalesce(p.is_admin, false)
    into v_is_admin
  from public.profiles p
  where p.id = p_user_id;

  if v_is_admin is true then
    return true;
  end if;

  -- Already cleared slides (e.g. #4 or #50 cleared via practice plan) are always reviewable in Slides tab
  select coalesce(pr.is_cleared, false)
    into v_is_cleared
  from public.coaching_user_slide_progress pr
  where pr.user_id = p_user_id
    and pr.slide_id = p_slide_id;

  if v_is_cleared is true then
    return true;
  end if;

  select c.slug into v_course_slug
  from public.coaching_slide_courses c
  where c.id = v_slide.course_id;

  if v_course_slug = 'onboarding-questionnaire' and v_slide.order_index = 1 then
    return true;
  end if;

  if not exists (
    select 1
    from public.coaching_settings s
    where s.key = 'slide_courses_audience'
      and s.audience = 'subscribers'
  ) then
    return false;
  end if;

  select coalesce(u.max_unlocked_order, 0)
    into v_max_order
  from public.coaching_user_slide_unlocks u
  where u.user_id = p_user_id and u.course_id = v_slide.course_id;

  select exists (
    select 1
    from public.coaching_user_slide_direct_unlocks du
    where du.user_id = p_user_id
      and du.slide_id = p_slide_id
  ) into v_direct_unlocked;

  if v_slide.order_index > v_max_order and not v_direct_unlocked then
    return false;
  end if;

  -- Uncleared slide in Slides tab requires previous slide to be cleared
  if v_slide.order_index > 1 then
    select coalesce(p.is_cleared, false)
      into v_prev_cleared
    from public.coaching_slides prev
    left join public.coaching_user_slide_progress p
      on p.slide_id = prev.id and p.user_id = p_user_id
    where prev.course_id = v_slide.course_id
      and prev.order_index = v_slide.order_index - 1
    limit 1;
    if v_prev_cleared is not true then
      return false;
    end if;
  end if;

  return true;
end;
$$;

-- Practice plan tasks allow jumping directly to assigned slide (#4, #50, etc.) even when prior slides are uncleared.
create or replace function public.coaching_can_access_slide(
  p_user_id uuid,
  p_slide_id uuid,
  p_coaching_task_id uuid default null
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_task public.coaching_day_tasks%rowtype;
begin
  if p_coaching_task_id is not null then
    select t.*
      into v_task
    from public.coaching_day_tasks t
    where t.id = p_coaching_task_id
      and t.user_id = p_user_id
      and t.slide_id = p_slide_id;

    if v_task.id is not null
      and public.coaching_day_is_reachable(v_task.day_id, p_user_id)
      and exists (
        select 1
        from public.coaching_slides s
        where s.id = p_slide_id
          and s.is_published is true
      ) then
      return true;
    end if;
    return false;
  end if;

  return public.coaching_slide_is_unlocked_for_user(p_user_id, p_slide_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Update slide detail, quiz, questionnaire, embedded clear, and add complete_coaching_slide
-- ---------------------------------------------------------------------------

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
  v_slide public.coaching_slides%rowtype;
  v_questions jsonb := '[]'::jsonb;
  v_q jsonb;
  v_opts jsonb;
  v_i integer;
  v_completed_embedded jsonb := '[]'::jsonb;
  v_submission_count integer := 0;
  v_latest_submitted_at timestamptz := null;
  v_task_ok boolean := false;
  v_embedded_total integer := 0;
  v_embedded_done integer := 0;
  v_embedded_required integer := 0;
  v_embedded_satisfied boolean := true;
begin
  if v_caller is null or not public.caller_can_read_coaching() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select s.* into v_slide from public.coaching_slides s where s.id = p_slide_id;
  if v_slide.id is null or v_slide.is_published is not true then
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

  return jsonb_build_object(
    'locked', false,
    'id', v_slide.id,
    'course_id', v_slide.course_id,
    'order_index', v_slide.order_index,
    'title', v_slide.title,
    'title_en', v_slide.title_en,
    'blocks', v_slide.blocks,
    'quiz_questions', v_questions,
    'questionnaire_questions', coalesce(v_slide.questionnaire_questions, '[]'::jsonb),
    'completed_embedded_task_ids', v_completed_embedded,
    'embedded_tasks_required_count', v_slide.embedded_tasks_required_count,
    'embedded_tasks_total_count', coalesce(v_embedded_total, 0),
    'embedded_tasks_completed_count', coalesce(v_embedded_done, 0),
    'embedded_tasks_effective_required_count', coalesce(v_embedded_required, 0),
    'embedded_tasks_satisfied', coalesce(v_embedded_satisfied, true),
    'questionnaire_submission_count', v_submission_count,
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
  v_slide public.coaching_slides%rowtype;
  v_results jsonb := '[]'::jsonb;
  v_total_count integer := 0;
  v_correct_count integer := 0;
  v_all_correct boolean := true;
  v_should_clear boolean := false;
  v_embedded_total integer := 0;
  v_embedded_done integer := 0;
  v_embedded_required integer := 0;
  v_embedded_satisfied boolean := true;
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

  select st.total_count, st.completed_count, st.required_count, st.is_satisfied
    into v_embedded_total, v_embedded_done, v_embedded_required, v_embedded_satisfied
  from public.coaching_slide_embedded_task_status(v_caller, p_slide_id, p_coaching_task_id) st;

  v_should_clear := (v_all_correct or coalesce(p_mark_cleared, false) is true)
    and coalesce(v_embedded_satisfied, true) is true;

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
    'results', v_results,
    'embedded_tasks_satisfied', coalesce(v_embedded_satisfied, true),
    'remaining_embedded_count', greatest(coalesce(v_embedded_required, 0) - coalesce(v_embedded_done, 0), 0)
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
  v_slide public.coaching_slides%rowtype;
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
  v_embedded_required integer := 0;
  v_embedded_satisfied boolean := true;
  v_cleared boolean := false;
begin
  if v_caller is null or not public.caller_can_read_coaching() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if not public.coaching_can_access_slide(v_caller, p_slide_id, p_coaching_task_id) then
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

  v_total := coalesce(jsonb_array_length(v_slide.questionnaire_questions), 0);
  if v_total = 0 then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  for v_i in 0 .. v_total - 1 loop
    v_q := v_slide.questionnaire_questions -> v_i;
    v_qid := v_q ->> 'id';
    v_qtype := coalesce(v_q ->> 'type', 'text');
    v_required := coalesce((v_q ->> 'required')::boolean, false);
    if v_required and v_qid is not null then
      v_val := coalesce(p_answers, '{}'::jsonb) -> v_qid;
      if v_val is null or v_val = 'null'::jsonb then
        raise exception 'missing required answer: %', v_qid using errcode = '22023';
      end if;
      if v_qtype = 'multi_choice' then
        if jsonb_typeof(v_val) <> 'array' or jsonb_array_length(v_val) = 0 then
          raise exception 'missing required answer: %', v_qid using errcode = '22023';
        end if;
      else
        if btrim(coalesce(coalesce(p_answers, '{}'::jsonb) ->> v_qid, '')) = '' then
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

  select st.total_count, st.completed_count, st.required_count, st.is_satisfied
    into v_embedded_total, v_embedded_done, v_embedded_required, v_embedded_satisfied
  from public.coaching_slide_embedded_task_status(v_caller, p_slide_id, p_coaching_task_id) st;

  v_cleared := coalesce(v_embedded_satisfied, true);

  insert into public.coaching_user_slide_progress (
    user_id,
    slide_id,
    is_cleared,
    cleared_at,
    attempt_count,
    updated_at
  )
  values (
    v_caller,
    p_slide_id,
    v_cleared,
    case when v_cleared then pg_catalog.now() else null end,
    1,
    pg_catalog.now()
  )
  on conflict (user_id, slide_id) do update
  set attempt_count = public.coaching_user_slide_progress.attempt_count + 1,
      is_cleared = public.coaching_user_slide_progress.is_cleared or excluded.is_cleared,
      cleared_at = case
        when public.coaching_user_slide_progress.is_cleared then public.coaching_user_slide_progress.cleared_at
        when excluded.is_cleared then pg_catalog.now()
        else null
      end,
      updated_at = pg_catalog.now();

  if v_cleared and p_coaching_task_id is not null and v_task.id is not null then
    perform public.record_coaching_day_task_clear(
      p_coaching_task_id,
      'done',
      jsonb_build_object('questionnaire_response_id', v_response_id)
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'response_id', v_response_id,
    'cleared', v_cleared,
    'embedded_tasks_satisfied', coalesce(v_embedded_satisfied, true),
    'remaining_embedded_count', greatest(coalesce(v_embedded_required, 0) - coalesce(v_embedded_done, 0), 0)
  );
end;
$$;

-- Records an embedded game task clear and returns updated progress/eligibility flag.
-- Slide completion itself is confirmed via the explicit complete_coaching_slide button.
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
  v_slide public.coaching_slides%rowtype;
  v_task public.coaching_day_tasks%rowtype;
  v_block_exists boolean := false;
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

  if nullif(btrim(coalesce(p_block_id, '')), '') is null then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  select s.* into v_slide from public.coaching_slides s where s.id = p_slide_id and s.is_published is true;
  if v_slide.id is null then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  select exists (
    select 1
    from jsonb_array_elements(coalesce(v_slide.blocks, '[]'::jsonb)) as elem
    where elem ->> 'type' = 'game_task'
      and elem ->> 'id' = p_block_id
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

    insert into public.coaching_slide_embedded_task_progress (
      user_id, slide_id, block_id, coaching_task_id, is_completed, completed_at, best_rank, updated_at
    ) values (
      v_caller, p_slide_id, p_block_id, p_coaching_task_id, true, pg_catalog.now(), nullif(btrim(p_rank), ''), pg_catalog.now()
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
      v_caller, p_slide_id, p_block_id, null, true, pg_catalog.now(), nullif(btrim(p_rank), ''), pg_catalog.now()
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
    'block_id', p_block_id,
    'embedded_tasks_total_count', coalesce(v_embedded_total, 0),
    'embedded_tasks_completed_count', coalesce(v_embedded_done, 0),
    'embedded_tasks_effective_required_count', coalesce(v_embedded_required, 0),
    'embedded_tasks_satisfied', coalesce(v_embedded_satisfied, true)
  );
end;
$$;

-- Explicit completion button RPC for slides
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
  v_slide public.coaching_slides%rowtype;
  v_task public.coaching_day_tasks%rowtype;
  v_embedded_total integer := 0;
  v_embedded_done integer := 0;
  v_embedded_required integer := 0;
  v_embedded_satisfied boolean := true;
  v_questionnaire_count integer := 0;
  v_questionnaire_answered boolean := false;
begin
  if v_caller is null or not public.caller_can_read_coaching() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if not public.coaching_can_access_slide(v_caller, p_slide_id, p_coaching_task_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select s.* into v_slide from public.coaching_slides s where s.id = p_slide_id and s.is_published is true;
  if v_slide.id is null then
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

  select st.total_count, st.completed_count, st.required_count, st.is_satisfied
    into v_embedded_total, v_embedded_done, v_embedded_required, v_embedded_satisfied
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

  insert into public.coaching_user_slide_progress (
    user_id,
    slide_id,
    is_cleared,
    cleared_at,
    attempt_count,
    updated_at
  ) values (
    v_caller,
    p_slide_id,
    true,
    pg_catalog.now(),
    1,
    pg_catalog.now()
  )
  on conflict (user_id, slide_id) do update
  set is_cleared = true,
      cleared_at = coalesce(public.coaching_user_slide_progress.cleared_at, pg_catalog.now()),
      attempt_count = public.coaching_user_slide_progress.attempt_count + 1,
      updated_at = pg_catalog.now();

  if p_coaching_task_id is not null and v_task.id is not null then
    perform public.record_coaching_day_task_clear(
      p_coaching_task_id,
      'done',
      jsonb_build_object('completed_embedded_count', v_embedded_done, 'required_embedded_count', v_embedded_required)
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'cleared', true,
    'remaining_embedded_count', 0
  );
end;
$$;

revoke all on function public.complete_coaching_slide(uuid, uuid) from public;
grant execute on function public.complete_coaching_slide(uuid, uuid) to authenticated, service_role;
