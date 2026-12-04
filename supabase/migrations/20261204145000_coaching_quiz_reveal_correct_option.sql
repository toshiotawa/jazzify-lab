-- Reveal the correct option only after grading, and only for incorrect questions.
-- Safe to run after 20261204130000_coaching_dedicated_page.sql.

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
  v_task_user uuid;
begin
  if v_caller is null or not public.caller_can_read_coaching() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if not public.coaching_slide_is_unlocked_for_user(v_caller, p_slide_id) then
    raise exception 'not allowed' using errcode = '42501';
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

    if p_coaching_task_id is not null then
      select t.user_id into v_task_user
      from public.coaching_day_tasks t
      where t.id = p_coaching_task_id;

      if v_task_user = v_caller then
        perform public.record_coaching_day_task_clear(
          p_coaching_task_id,
          case when v_all_correct then 'S' else 'good' end,
          jsonb_build_object('correct_count', v_correct_count, 'total_count', v_total_count)
        );
      end if;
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

revoke all on function public.submit_coaching_slide_quiz(uuid, jsonb, uuid, boolean) from public;
grant execute on function public.submit_coaching_slide_quiz(uuid, jsonb, uuid, boolean) to authenticated, service_role;
