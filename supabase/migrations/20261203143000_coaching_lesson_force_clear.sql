-- Force clear applies to a coaching lesson, not to each task.
-- The previous function marked one lesson_song row. This replaces it.

alter table public.user_lesson_progress
  add column if not exists clear_source text not null default 'play',
  add column if not exists cleared_by uuid references public.profiles (id) on delete set null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'user_lesson_progress_clear_source_check'
  ) then
    alter table public.user_lesson_progress
      add constraint user_lesson_progress_clear_source_check
      check (clear_source in ('play', 'force'));
  end if;
end $$;

comment on column public.user_lesson_progress.clear_source is
  'play is a normal quest completion. force marks the coaching lesson cleared with no XP or ranking.';
comment on column public.user_lesson_progress.cleared_by is
  'Profile that force-cleared the lesson. Null for a normal completion.';

create or replace function public.force_clear_coaching_lesson(
  p_target_user_id uuid,
  p_lesson_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_course_id uuid;
  v_course_coaching boolean;
  v_is_admin boolean;
  v_existing_id uuid;
  v_already boolean;
  v_updated integer := 0;
begin
  if v_caller is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if p_target_user_id is null or p_lesson_id is null then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  select p.is_admin
    into v_is_admin
  from public.profiles p
  where p.id = v_caller;

  if v_is_admin is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.profiles target_profile where target_profile.id = p_target_user_id
  ) then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  select l.course_id, coalesce(c.coaching_only, false)
    into v_course_id, v_course_coaching
  from public.lessons l
  left join public.courses c on c.id = l.course_id
  where l.id = p_lesson_id;

  if v_course_id is null then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  if v_course_coaching is not true then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if v_is_admin is not true then
    if p_target_user_id <> v_caller or not public.caller_can_read_coaching_courses() then
      raise exception 'not allowed' using errcode = '42501';
    end if;
  end if;

  select progress.id, progress.completed
    into v_existing_id, v_already
  from public.user_lesson_progress progress
  where progress.user_id = p_target_user_id
    and progress.lesson_id = p_lesson_id
  limit 1;

  if v_existing_id is not null and v_already is true then
    return jsonb_build_object('ok', true, 'already_completed', true);
  end if;

  if v_existing_id is not null then
    update public.user_lesson_progress
    set
      completed = true,
      completion_date = pg_catalog.now(),
      is_unlocked = true,
      clear_source = 'force',
      cleared_by = v_caller
    where id = v_existing_id
      and completed is not true;
    get diagnostics v_updated = row_count;
    if v_updated = 0 then
      return jsonb_build_object('ok', false, 'already_completed', false);
    end if;
  else
    begin
      insert into public.user_lesson_progress (
        user_id,
        lesson_id,
        course_id,
        completed,
        completion_date,
        is_unlocked,
        clear_source,
        cleared_by
      ) values (
        p_target_user_id,
        p_lesson_id,
        v_course_id,
        true,
        pg_catalog.now(),
        true,
        'force',
        v_caller
      );
    exception
      when unique_violation then
        update public.user_lesson_progress
        set
          completed = true,
          completion_date = pg_catalog.now(),
          is_unlocked = true,
          clear_source = 'force',
          cleared_by = v_caller
        where user_id = p_target_user_id
          and lesson_id = p_lesson_id
          and completed is not true;
        get diagnostics v_updated = row_count;
        if v_updated = 0 then
          return jsonb_build_object('ok', false, 'already_completed', false);
        end if;
    end;
  end if;

  return jsonb_build_object('ok', true, 'already_completed', false);
end;
$$;

revoke all on function public.force_clear_coaching_lesson(uuid, uuid) from public, anon, authenticated;
grant execute on function public.force_clear_coaching_lesson(uuid, uuid) to authenticated, service_role;

drop function if exists public.force_clear_lesson_requirement(uuid, uuid);
drop function if exists public.admin_lesson_requirement_progress(uuid, uuid);
