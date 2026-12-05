-- Coaching review fixes:
-- 1. Strict sequential check in Slides tab: an uncleared slide #K requires ALL prior published slides (< K) to be cleared,
--    so clearing #4 via a practice-plan task allows reviewing #4 alone without prematurely unlocking #5.
-- 2. Return context-scoped questionnaire_answered_in_context from fetch_coaching_slide_detail for repeat tasks.
-- 3. Require quiz attempt in complete_coaching_slide when slide has quiz questions.
-- 4. Do not reset active block on payment_issue_no_access -> active recovery (only trigger reactivation onboarding from expired).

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
  v_has_uncleared_prior boolean := false;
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

  -- Uncleared slide #K in Slides tab requires ALL prior published slides (< K) to be cleared
  if v_slide.order_index > 1 then
    select exists (
      select 1
      from public.coaching_slides prev
      left join public.coaching_user_slide_progress p
        on p.slide_id = prev.id and p.user_id = p_user_id
      where prev.course_id = v_slide.course_id
        and prev.is_published is true
        and prev.order_index < v_slide.order_index
        and coalesce(p.is_cleared, false) is not true
    ) into v_has_uncleared_prior;
    if v_has_uncleared_prior then
      return false;
    end if;
  end if;

  return true;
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
  v_slide public.coaching_slides%rowtype;
  v_questions jsonb := '[]'::jsonb;
  v_q jsonb;
  v_opts jsonb;
  v_i integer;
  v_completed_embedded jsonb := '[]'::jsonb;
  v_submission_count integer := 0;
  v_latest_submitted_at timestamptz := null;
  v_answered_in_context boolean := false;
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

  select exists (
    select 1
    from public.coaching_questionnaire_responses r
    where r.user_id = v_caller
      and r.slide_id = p_slide_id
      and (p_coaching_task_id is null or r.coaching_task_id = p_coaching_task_id)
  ) into v_answered_in_context;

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
    'questionnaire_answered_in_context', v_answered_in_context,
    'latest_questionnaire_submitted_at', v_latest_submitted_at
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
  v_slide public.coaching_slides%rowtype;
  v_task public.coaching_day_tasks%rowtype;
  v_embedded_total integer := 0;
  v_embedded_done integer := 0;
  v_embedded_required integer := 0;
  v_embedded_satisfied boolean := true;
  v_questionnaire_count integer := 0;
  v_questionnaire_answered boolean := false;
  v_quiz_count integer := 0;
  v_quiz_attempted boolean := false;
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

  v_quiz_count := coalesce(jsonb_array_length(v_slide.quiz_questions), 0);
  if v_quiz_count > 0 then
    select exists (
      select 1
      from public.coaching_user_slide_progress pr
      where pr.user_id = v_caller
        and pr.slide_id = p_slide_id
        and pr.attempt_count > 0
    ) into v_quiz_attempted;
    if not v_quiz_attempted then
      return jsonb_build_object(
        'ok', false,
        'cleared', false,
        'reason', 'quiz_required',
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

-- Only treat expired -> active as a new reactivation block; payment_issue_no_access -> active preserves the ongoing block.
create or replace function public.coaching_subscription_after_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_new_active boolean;
  v_has_any_cycle boolean := false;
  v_trigger_key text;
begin
  v_new_active := new.entitlement_state in (
    'active',
    'payment_issue_with_access',
    'cancelled_but_active_until_end'
  );

  if not v_new_active then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if old.entitlement_state <> 'expired' then
      return new;
    end if;
    v_trigger_key := 'sub_reactivate:' || new.id::text || ':' || coalesce(
      to_char(new.current_period_starts_at at time zone 'UTC', 'YYYYMMDDHH24MISS'),
      to_char(pg_catalog.now() at time zone 'UTC', 'YYYYMMDD')
    );
    perform public.provision_coaching_onboarding(new.user_id, v_trigger_key, true);
  elsif tg_op = 'INSERT' then
    select exists (
      select 1 from public.coaching_cycles c where c.user_id = new.user_id
    ) into v_has_any_cycle;
    v_trigger_key := 'sub_insert:' || new.id::text;
    perform public.provision_coaching_onboarding(new.user_id, v_trigger_key, v_has_any_cycle);
  end if;

  return new;
end;
$$;
