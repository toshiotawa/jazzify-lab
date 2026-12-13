-- Preserve the existing signature, grants and access checks from 20261208213000.
-- Return only display fields. The answer key remains on the grading path.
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
        'prompt_en', case when jsonb_typeof(v_q -> 'prompt_en') = 'string' then v_q -> 'prompt_en' end,
        'options', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'id', opt -> 'id',
            'label', opt -> 'label',
            'label_en', case when jsonb_typeof(opt -> 'label_en') = 'string' then opt -> 'label_en' end
          ) order by pos), '[]'::jsonb)
          from jsonb_array_elements(v_opts) with ordinality as choices(opt, pos)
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
