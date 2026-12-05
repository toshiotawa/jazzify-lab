-- Coaching system-wide security, RLS, RPC integrity, and onboarding reliability fixes.

-- ---------------------------------------------------------------------------
-- 1. C-1 & L-1: Tighten coaching_messages RLS & storage upload policy
-- ---------------------------------------------------------------------------

drop policy if exists coaching_messages_insert on public.coaching_messages;
create policy coaching_messages_insert on public.coaching_messages
  for insert to authenticated with check (
    (
      user_id = (select auth.uid())
      and sender_id = (select auth.uid())
      and sender_role = 'student'
      and public.caller_can_read_coaching()
    )
    or (
      exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
      and sender_role in ('coach', 'ai')
    )
  );

-- Disallow direct client UPDATE on coaching_messages for students (unsend goes through unsend_coaching_message RPC)
drop policy if exists coaching_messages_update_own on public.coaching_messages;
drop policy if exists coaching_messages_admin_update on public.coaching_messages;
create policy coaching_messages_admin_update on public.coaching_messages
  for update to authenticated
  using (
    exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
  )
  with check (
    exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
  );

create or replace function public.unsend_coaching_message(p_message_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_msg public.coaching_messages%rowtype;
  v_is_admin boolean := false;
begin
  if v_caller is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select coalesce(p.is_admin, false) into v_is_admin from public.profiles p where p.id = v_caller;

  if not v_is_admin and not public.caller_can_read_coaching() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select m.* into v_msg from public.coaching_messages m where m.id = p_message_id;
  if v_msg.id is null then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  if v_msg.sender_id <> v_caller and not v_is_admin then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  update public.coaching_messages
  set
    deleted_at = pg_catalog.now(),
    body = '',
    attachment_type = null,
    attachment_path = null,
    attachment_name = null
  where id = p_message_id;

  return jsonb_build_object(
    'ok', true,
    'attachment_path', v_msg.attachment_path
  );
end;
$$;

drop policy if exists coaching_messages_storage_insert on storage.objects;
create policy coaching_messages_storage_insert on storage.objects
  for insert to authenticated with check (
    bucket_id = 'coaching-messages'
    and (
      (
        (storage.foldername(name))[1] = (select auth.uid())::text
        and public.caller_can_read_coaching()
      )
      or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
    )
  );

-- ---------------------------------------------------------------------------
-- 2. C-2: Disallow direct client INSERT/UPDATE/DELETE on coaching_user_slide_progress
-- ---------------------------------------------------------------------------

drop policy if exists coaching_user_slide_progress_owner_insert on public.coaching_user_slide_progress;
drop policy if exists coaching_user_slide_progress_owner_update on public.coaching_user_slide_progress;
revoke insert, update, delete on public.coaching_user_slide_progress from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. M-3 / Web #4: Context-scoped quiz attempt tracking for repeat tasks
-- ---------------------------------------------------------------------------

create table if not exists public.coaching_slide_quiz_task_attempts (
  user_id uuid not null references auth.users (id) on delete cascade,
  slide_id uuid not null references public.coaching_slides (id) on delete cascade,
  coaching_task_id uuid not null references public.coaching_day_tasks (id) on delete cascade,
  attempted_at timestamptz not null default pg_catalog.now(),
  primary key (user_id, slide_id, coaching_task_id)
);

alter table public.coaching_slide_quiz_task_attempts enable row level security;

drop policy if exists coaching_slide_quiz_task_attempts_select on public.coaching_slide_quiz_task_attempts;
create policy coaching_slide_quiz_task_attempts_select on public.coaching_slide_quiz_task_attempts
  for select to authenticated using (
    user_id = (select auth.uid())
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
  );

revoke all on public.coaching_slide_quiz_task_attempts from public, anon, authenticated;
grant select on public.coaching_slide_quiz_task_attempts to authenticated;
grant all on public.coaching_slide_quiz_task_attempts to service_role;

-- ---------------------------------------------------------------------------
-- 4. H-3: Harden coaching_user_local_today against POSIX timezone offsets (e.g. UTC-167)
-- ---------------------------------------------------------------------------

create or replace function public.coaching_user_local_today(p_user_id uuid)
returns date
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_raw_tz text;
  v_country text;
  v_tz text := null;
  v_fallback_tz text;
begin
  select nullif(btrim(p.timezone), ''), upper(coalesce(p.country, ''))
    into v_raw_tz, v_country
  from public.profiles p
  where p.id = p_user_id;

  v_fallback_tz := case v_country
    when 'JP' then 'Asia/Tokyo'
    when 'US' then 'America/New_York'
    when 'CA' then 'America/Toronto'
    when 'GB' then 'Europe/London'
    when 'AU' then 'Australia/Sydney'
    when 'NZ' then 'Pacific/Auckland'
    when 'KR' then 'Asia/Seoul'
    when 'TW' then 'Asia/Taipei'
    when 'HK' then 'Asia/Hong_Kong'
    when 'SG' then 'Asia/Singapore'
    when 'DE' then 'Europe/Berlin'
    when 'FR' then 'Europe/Paris'
    when 'ES' then 'Europe/Madrid'
    when 'IT' then 'Europe/Rome'
    when 'NL' then 'Europe/Amsterdam'
    when 'BR' then 'America/Sao_Paulo'
    when 'MX' then 'America/Mexico_City'
    else 'UTC'
  end;

  -- Accept only canonical IANA timezone names present in pg_timezone_names (reject POSIX offsets like UTC-167)
  if v_raw_tz is not null
    and v_raw_tz ~ '^(UTC|Etc/UTC|[A-Za-z_]+/[A-Za-z0-9_+\-/]+)$'
    and exists (
      select 1
      from pg_catalog.pg_timezone_names tzn
      where tzn.name = v_raw_tz
    ) then
    v_tz := v_raw_tz;
  else
    v_tz := v_fallback_tz;
  end if;

  begin
    return (pg_catalog.now() at time zone v_tz)::date;
  exception
    when others then
      return (pg_catalog.now() at time zone 'UTC')::date;
  end;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. H-8, M-1, L-2: Course publication check, direct unlock bypass, and admin draft preview
-- ---------------------------------------------------------------------------

drop policy if exists coaching_slides_list_read on public.coaching_slides;
create policy coaching_slides_list_read on public.coaching_slides
  for select to authenticated using (
    exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.is_admin is true
    )
    or (
      is_published is true
      and exists (
        select 1
        from public.coaching_slide_courses c
        where c.id = coaching_slides.course_id
          and c.is_published is true
      )
      and (
        public.coaching_slide_catalog_visible_to_caller()
        or (
          public.caller_can_read_coaching()
          and (
            exists (
              select 1
              from public.coaching_slide_courses c
              where c.id = coaching_slides.course_id
                and c.slug = 'onboarding-questionnaire'
            )
            or exists (
              select 1
              from public.coaching_day_tasks t
              where t.slide_id = coaching_slides.id
                and t.user_id = (select auth.uid())
            )
          )
        )
      )
    )
  );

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
  v_course_published boolean := false;
  v_is_admin boolean := false;
  v_is_cleared boolean := false;
  v_max_order integer := 0;
  v_direct_unlocked boolean := false;
  v_has_uncleared_prior boolean := false;
begin
  select coalesce(p.is_admin, false)
    into v_is_admin
  from public.profiles p
  where p.id = p_user_id;

  select s.* into v_slide
  from public.coaching_slides s
  where s.id = p_slide_id;

  if v_slide.id is null then
    return false;
  end if;

  if v_is_admin is true then
    return true;
  end if;

  if v_slide.is_published is not true then
    return false;
  end if;

  select c.slug, coalesce(c.is_published, false)
    into v_course_slug, v_course_published
  from public.coaching_slide_courses c
  where c.id = v_slide.course_id;

  if v_course_published is not true then
    return false;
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
  v_is_admin boolean := false;
begin
  select coalesce(p.is_admin, false)
    into v_is_admin
  from public.profiles p
  where p.id = p_user_id;

  if v_is_admin then
    return exists (select 1 from public.coaching_slides s where s.id = p_slide_id);
  end if;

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
        join public.coaching_slide_courses c on c.id = s.course_id
        where s.id = p_slide_id
          and s.is_published is true
          and c.is_published is true
      ) then
      return true;
    end if;
    return false;
  end if;

  return public.coaching_slide_is_unlocked_for_user(p_user_id, p_slide_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. H-1: Internal day-task completion helper & hardened record_coaching_day_task_clear
-- ---------------------------------------------------------------------------

create or replace function public.coaching_internal_complete_day_task(
  p_user_id uuid,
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
  v_task public.coaching_day_tasks%rowtype;
  v_note text;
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

revoke all on function public.coaching_internal_complete_day_task(uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.coaching_internal_complete_day_task(uuid, uuid, text, jsonb) to service_role;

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

  -- Slide tasks must be cleared through the slide completion / quiz / questionnaire RPCs
  if v_task.task_type = 'slide' and not v_is_admin then
    raise exception 'slide task must be completed via slide flow' using errcode = '42501';
  end if;

  return public.coaching_internal_complete_day_task(v_task.user_id, p_task_id, p_rank, p_metadata);
end;
$$;

create or replace function public.record_coaching_goal_set_lesson_clear(p_lesson_song_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_lesson_id uuid;
  v_goal_set_id uuid;
  v_is_goal_set boolean;
  v_clear_conditions jsonb;
begin
  if v_user_id is null or p_lesson_song_id is null then
    return false;
  end if;

  if not public.caller_can_read_coaching_courses() then
    return false;
  end if;

  select
    lesson_song.lesson_id,
    lesson_song.training_goal_set_id,
    lesson_song.is_training_goal_set,
    lesson_song.clear_conditions
  into v_lesson_id, v_goal_set_id, v_is_goal_set, v_clear_conditions
  from public.lesson_songs as lesson_song
  where lesson_song.id = p_lesson_song_id;

  if not found
    or v_is_goal_set is not true
    or v_goal_set_id is null
    or not public.lesson_course_is_coaching_only(v_lesson_id)
    or not public.lesson_song_is_shareable(v_clear_conditions)
    or not public.training_goal_set_meets_requirements(v_user_id, v_goal_set_id) then
    return false;
  end if;

  perform public.apply_lesson_requirement_play_clear(
    v_user_id,
    v_lesson_id,
    p_lesson_song_id,
    'S'
  );
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. H-2, M-1, M-3, M-4, L-2, Web #4: Slide detail / quiz / questionnaire / complete / embedded RPCs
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
  v_is_admin boolean := false;
  v_slide public.coaching_slides%rowtype;
  v_course_published boolean := false;
  v_questions jsonb := '[]'::jsonb;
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
  v_embedded_required integer := 0;
  v_embedded_satisfied boolean := true;
  v_questionnaire_count integer := 0;
  v_questionnaire_answered boolean := true;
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

  select st.total_count, st.completed_count, st.required_count, st.is_satisfied
    into v_embedded_total, v_embedded_done, v_embedded_required, v_embedded_satisfied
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
        cleared_at = coalesce(cleared_at, pg_catalog.now()),
        updated_at = pg_catalog.now()
    where user_id = v_caller and slide_id = p_slide_id;

    if p_coaching_task_id is not null and v_task.id is not null then
      perform public.coaching_internal_complete_day_task(
        v_caller,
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
  v_embedded_required integer := 0;
  v_embedded_satisfied boolean := true;
  v_quiz_count integer := 0;
  v_quiz_attempted boolean := true;
  v_cleared boolean := false;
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

  select st.total_count, st.completed_count, st.required_count, st.is_satisfied
    into v_embedded_total, v_embedded_done, v_embedded_required, v_embedded_satisfied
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

  if v_cleared then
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
      true,
      pg_catalog.now(),
      0,
      pg_catalog.now()
    )
    on conflict (user_id, slide_id) do update
    set is_cleared = true,
        cleared_at = coalesce(public.coaching_user_slide_progress.cleared_at, pg_catalog.now()),
        updated_at = pg_catalog.now();

    if p_coaching_task_id is not null and v_task.id is not null then
      perform public.coaching_internal_complete_day_task(
        v_caller,
        p_coaching_task_id,
        'done',
        jsonb_build_object('questionnaire_response_id', v_response_id)
      );
    end if;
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
    case when v_quiz_count > 0 then 1 else 0 end,
    pg_catalog.now()
  )
  on conflict (user_id, slide_id) do update
  set is_cleared = true,
      cleared_at = coalesce(public.coaching_user_slide_progress.cleared_at, pg_catalog.now()),
      updated_at = pg_catalog.now();

  if p_coaching_task_id is not null and v_task.id is not null then
    perform public.coaching_internal_complete_day_task(
      v_caller,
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

-- ---------------------------------------------------------------------------
-- 8. M-4: Protect already-completed days in force_clear_coaching_day & safe jsonb boolean check
-- ---------------------------------------------------------------------------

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
    clear_source = 'force',
    cleared_by = v_caller,
    updated_at = pg_catalog.now()
  where d.id = p_day_id
    and d.is_completed is not true;

  return jsonb_build_object('ok', true, 'day_id', p_day_id);
end;
$$;

create or replace function public.coaching_dedupe_default_text_report()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.task_type = 'text_report' and coalesce((new.launch_config -> 'autoDefault') = 'true'::jsonb, false) is not true then
    delete from public.coaching_day_tasks t
    where t.day_id = new.day_id
      and t.task_type = 'text_report'
      and t.is_completed is not true
      and (t.launch_config -> 'autoDefault') = 'true'::jsonb;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. H-4: Advisory lock + incomplete -> active activation handling for onboarding
-- ---------------------------------------------------------------------------

create or replace function public.provision_coaching_onboarding(
  p_user_id uuid,
  p_trigger_key text,
  p_force_new_block boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date;
  v_cycle_id uuid;
  v_cycle_number integer;
  v_day_id uuid;
  v_questionnaire_course_id uuid;
  v_questionnaire_slide_id uuid;
  v_inserted_run uuid;
  v_has_active_cycle boolean := false;
begin
  if p_user_id is null or nullif(btrim(coalesce(p_trigger_key, '')), '') is null then
    return jsonb_build_object('ok', false, 'reason', 'invalid_args');
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('coaching_onboarding:' || p_user_id::text));

  insert into public.coaching_onboarding_runs (user_id, trigger_key)
  values (p_user_id, p_trigger_key)
  on conflict (trigger_key) do nothing
  returning id into v_inserted_run;

  if v_inserted_run is null then
    return jsonb_build_object('ok', true, 'skipped', true);
  end if;

  v_today := public.coaching_user_local_today(p_user_id);

  select c.id, s.id
    into v_questionnaire_course_id, v_questionnaire_slide_id
  from public.coaching_slide_courses c
  join public.coaching_slides s on s.course_id = c.id and s.order_index = 1
  where c.slug = 'onboarding-questionnaire'
  limit 1;

  if v_questionnaire_course_id is not null then
    insert into public.coaching_user_slide_unlocks (user_id, course_id, max_unlocked_order)
    values (p_user_id, v_questionnaire_course_id, 1)
    on conflict (user_id, course_id) do update
    set max_unlocked_order = greatest(public.coaching_user_slide_unlocks.max_unlocked_order, 1),
        updated_at = pg_catalog.now();
  end if;

  select exists (
    select 1
    from public.coaching_cycles c
    where c.user_id = p_user_id
      and c.status = 'active'
  ) into v_has_active_cycle;

  if p_force_new_block or not v_has_active_cycle then
    if p_force_new_block then
      update public.coaching_cycles
      set status = 'completed', updated_at = pg_catalog.now()
      where user_id = p_user_id
        and status = 'active';
    end if;

    select coalesce(max(c.cycle_number), 0) + 1
      into v_cycle_number
    from public.coaching_cycles c
    where c.user_id = p_user_id;

    insert into public.coaching_cycles (
      user_id,
      cycle_number,
      title,
      title_en,
      goal_summary,
      goal_summary_en,
      start_date,
      end_date,
      status
    ) values (
      p_user_id,
      v_cycle_number,
      format('第%sブロック', v_cycle_number),
      format('Block %s', v_cycle_number),
      'まずは初回アンケートで目標と練習環境を共有しましょう。',
      'Start with the initial questionnaire to share your goals and practice setup.',
      v_today,
      v_today + 13,
      'active'
    )
    returning id into v_cycle_id;

    insert into public.coaching_days (
      cycle_id,
      user_id,
      day_number,
      scheduled_date,
      title,
      title_en,
      coach_message,
      coach_message_en
    ) values (
      v_cycle_id,
      p_user_id,
      1,
      v_today,
      '初回アンケート',
      'Initial Questionnaire',
      'まずは初回アンケートに回答して、あなたのことを教えてください。',
      'Please start by completing the initial questionnaire so we can tailor your plan.'
    )
    returning id into v_day_id;

    if v_questionnaire_slide_id is not null then
      insert into public.coaching_day_tasks (
        day_id,
        user_id,
        order_index,
        task_type,
        title,
        title_en,
        description,
        description_en,
        slide_id,
        is_required
      ) values (
        v_day_id,
        p_user_id,
        1,
        'slide',
        '初回アンケート',
        'Initial Questionnaire',
        '楽器・経験・目標・練習環境を教えてください。',
        'Tell us about your instrument, experience, goals, and schedule.',
        v_questionnaire_slide_id,
        true
      );
    end if;

    update public.coaching_onboarding_runs
    set cycle_id = v_cycle_id
    where id = v_inserted_run;
  end if;

  perform public.coaching_insert_welcome_messages(p_user_id);

  return jsonb_build_object('ok', true, 'cycle_id', v_cycle_id);
end;
$$;

create or replace function public.coaching_subscription_after_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_new_active boolean;
  v_has_prior_cycle boolean := false;
  v_already_activated boolean := false;
  v_activate_key text;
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

  v_activate_key := 'sub_activate:' || new.id::text;

  select exists (
    select 1
    from public.coaching_onboarding_runs r
    where r.trigger_key in (v_activate_key, 'sub_insert:' || new.id::text)
  ) into v_already_activated;

  if tg_op = 'INSERT' or not v_already_activated then
    -- Treat an existing cycle created > 5 minutes ago (or already completed) as a prior contract requiring a new block;
    -- preserve a freshly auto-created active Block 1 from ensure_coaching_onboarding racing with webhook insert.
    select exists (
      select 1
      from public.coaching_cycles c
      where c.user_id = new.user_id
        and (
          c.status <> 'active'
          or c.created_at < pg_catalog.now() - interval '5 minutes'
        )
    ) into v_has_prior_cycle;

    perform public.provision_coaching_onboarding(new.user_id, v_activate_key, v_has_prior_cycle);
    return new;
  end if;

  -- Already-activated subscription: only provision a new block on genuine expired -> active reactivation
  if tg_op = 'UPDATE' and old.entitlement_state = 'expired' then
    v_trigger_key := 'sub_reactivate:' || new.id::text || ':' || coalesce(
      to_char(new.current_period_starts_at at time zone 'UTC', 'YYYYMMDDHH24MISS'),
      to_char(pg_catalog.now() at time zone 'UTC', 'YYYYMMDD')
    );
    perform public.provision_coaching_onboarding(new.user_id, v_trigger_key, true);
  end if;

  return new;
end;
$$;

create or replace function public.ensure_coaching_onboarding()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_has_cycle boolean := false;
  v_has_coach_message boolean := false;
  v_questionnaire_course_id uuid;
  v_today date;
  v_cycle_id uuid;
  v_day_id uuid;
  v_questionnaire_slide_id uuid;
  v_cycle_number integer;
  v_created_cycle boolean := false;
  v_created_messages boolean := false;
begin
  if v_caller is null or not public.caller_can_read_coaching() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('coaching_onboarding:' || v_caller::text));

  select c.id, s.id
    into v_questionnaire_course_id, v_questionnaire_slide_id
  from public.coaching_slide_courses c
  join public.coaching_slides s on s.course_id = c.id and s.order_index = 1
  where c.slug = 'onboarding-questionnaire'
  limit 1;

  if v_questionnaire_course_id is not null then
    insert into public.coaching_user_slide_unlocks (user_id, course_id, max_unlocked_order)
    values (v_caller, v_questionnaire_course_id, 1)
    on conflict (user_id, course_id) do update
    set max_unlocked_order = greatest(public.coaching_user_slide_unlocks.max_unlocked_order, 1),
        updated_at = pg_catalog.now();
  end if;

  select exists (
    select 1 from public.coaching_cycles c where c.user_id = v_caller
  ) into v_has_cycle;

  if not v_has_cycle then
    v_today := public.coaching_user_local_today(v_caller);
    select coalesce(max(c.cycle_number), 0) + 1 into v_cycle_number
    from public.coaching_cycles c
    where c.user_id = v_caller;

    insert into public.coaching_cycles (
      user_id, cycle_number, title, title_en, goal_summary, goal_summary_en, start_date, end_date, status
    ) values (
      v_caller,
      v_cycle_number,
      format('第%sブロック', v_cycle_number),
      format('Block %s', v_cycle_number),
      'まずは初回アンケートで目標と練習環境を共有しましょう。',
      'Start with the initial questionnaire to share your goals and practice setup.',
      v_today,
      v_today + 13,
      'active'
    )
    returning id into v_cycle_id;

    insert into public.coaching_days (
      cycle_id, user_id, day_number, scheduled_date, title, title_en, coach_message, coach_message_en
    ) values (
      v_cycle_id,
      v_caller,
      1,
      v_today,
      '初回アンケート',
      'Initial Questionnaire',
      'まずは初回アンケートに回答して、あなたのことを教えてください。',
      'Please start by completing the initial questionnaire so we can tailor your plan.'
    )
    returning id into v_day_id;

    if v_questionnaire_slide_id is not null then
      insert into public.coaching_day_tasks (
        day_id, user_id, order_index, task_type, title, title_en, description, description_en, slide_id, is_required
      ) values (
        v_day_id,
        v_caller,
        1,
        'slide',
        '初回アンケート',
        'Initial Questionnaire',
        '楽器・経験・目標・練習環境を教えてください。',
        'Tell us about your instrument, experience, goals, and schedule.',
        v_questionnaire_slide_id,
        true
      );
    end if;

    v_created_cycle := true;
  end if;

  select exists (
    select 1
    from public.coaching_messages m
    where m.user_id = v_caller
      and m.deleted_at is null
      and m.sender_role in ('coach', 'ai')
  ) into v_has_coach_message;

  if not v_has_coach_message then
    perform public.coaching_insert_welcome_messages(v_caller);
    v_created_messages := true;
  end if;

  return jsonb_build_object(
    'ok', true,
    'created_cycle', v_created_cycle,
    'created_messages', v_created_messages
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 10. C-3: Revoke direct authenticated EXECUTE on internal SECURITY DEFINER helpers
-- ---------------------------------------------------------------------------

revoke all on function public.coaching_refresh_day_completion(uuid) from public, anon, authenticated;
grant execute on function public.coaching_refresh_day_completion(uuid) to service_role;

revoke all on function public.coaching_user_local_today(uuid) from public, anon, authenticated;
grant execute on function public.coaching_user_local_today(uuid) to service_role;

revoke all on function public.coaching_day_is_reachable(uuid, uuid) from public, anon, authenticated;
grant execute on function public.coaching_day_is_reachable(uuid, uuid) to service_role;

revoke all on function public.coaching_slide_is_unlocked_for_user(uuid, uuid) from public, anon, authenticated;
grant execute on function public.coaching_slide_is_unlocked_for_user(uuid, uuid) to service_role;

revoke all on function public.coaching_can_access_slide(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.coaching_can_access_slide(uuid, uuid, uuid) to service_role;

revoke all on function public.coaching_slide_embedded_task_status(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.coaching_slide_embedded_task_status(uuid, uuid, uuid) to service_role;

drop function if exists public.coaching_slide_pending_embedded_task_ids(uuid, uuid, uuid);
