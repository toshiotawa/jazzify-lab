-- Coaching courses are Japan-only. Force-clear marks a coaching task complete
-- without score, XP, or ranking. Do not apply this file from the app deploy;
-- run it as a database migration before shipping the client that selects coaching_only.

alter table public.courses
  add column if not exists coaching_only boolean not null default false;

comment on column public.courses.coaching_only is
  'Japan coaching-plan course. Hidden unless the viewer is an admin or a Japan resident with coaching access.';

create index if not exists courses_coaching_only_idx
  on public.courses (order_index)
  where coaching_only;

alter table public.user_lesson_requirements_progress
  add column if not exists clear_source text not null default 'play',
  add column if not exists cleared_by uuid references public.profiles (id) on delete set null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'user_lesson_requirements_progress_clear_source_check'
  ) then
    alter table public.user_lesson_requirements_progress
      add constraint user_lesson_requirements_progress_clear_source_check
      check (clear_source in ('play', 'video', 'force'));
  end if;
end $$;

comment on column public.user_lesson_requirements_progress.clear_source is
  'play or video from practice. force is a manual clear with no score, XP, or ranking.';
comment on column public.user_lesson_requirements_progress.cleared_by is
  'Profile that force-cleared the task. Null for play and video clears.';

create or replace function public.profile_country_is_japan(p_country text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select upper(btrim(coalesce(p_country, ''))) in ('JP', 'JPN', 'JAPAN');
$$;

create or replace function public.caller_can_read_coaching_courses()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and (
        p.is_admin is true
        or (
          public.profile_country_is_japan(p.country)
          and (
            p.rank::text = 'coaching'
            or exists (
              select 1
              from public.coaching_subscriptions cs
              where cs.user_id = p.id
                and cs.entitlement_state in (
                  'active',
                  'payment_issue_with_access',
                  'cancelled_but_active_until_end'
                )
            )
          )
        )
      )
  );
$$;

create or replace function public.course_visible_to_caller(p_course_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_course_id is null then true
    when not exists (
      select 1
      from public.courses c
      where c.id = p_course_id
        and c.coaching_only is true
    ) then true
    else public.caller_can_read_coaching_courses()
  end;
$$;

create or replace function public.lesson_content_visible_to_caller(p_lesson_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_lesson_id is null then true
    else public.course_visible_to_caller((
      select l.course_id
      from public.lessons l
      where l.id = p_lesson_id
    ))
  end;
$$;

revoke all on function public.profile_country_is_japan(text) from public;
revoke all on function public.caller_can_read_coaching_courses() from public;
revoke all on function public.course_visible_to_caller(uuid) from public;
revoke all on function public.lesson_content_visible_to_caller(uuid) from public;

grant execute on function public.profile_country_is_japan(text) to anon, authenticated, service_role;
grant execute on function public.caller_can_read_coaching_courses() to anon, authenticated, service_role;
grant execute on function public.course_visible_to_caller(uuid) to anon, authenticated, service_role;
grant execute on function public.lesson_content_visible_to_caller(uuid) to anon, authenticated, service_role;

drop policy if exists coaching_only_courses_select on public.courses;
create policy coaching_only_courses_select
  on public.courses
  as restrictive
  for select
  to public
  using (
    coaching_only is not true
    or (select public.caller_can_read_coaching_courses())
  );

drop policy if exists coaching_only_lessons_select on public.lessons;
create policy coaching_only_lessons_select
  on public.lessons
  as restrictive
  for select
  to public
  using ((select public.course_visible_to_caller(course_id)));

drop policy if exists coaching_only_lesson_songs_select on public.lesson_songs;
create policy coaching_only_lesson_songs_select
  on public.lesson_songs
  as restrictive
  for select
  to public
  using ((select public.lesson_content_visible_to_caller(lesson_id)));

drop policy if exists coaching_only_lesson_videos_select on public.lesson_videos;
create policy coaching_only_lesson_videos_select
  on public.lesson_videos
  as restrictive
  for select
  to public
  using ((select public.lesson_content_visible_to_caller(lesson_id)));

drop policy if exists coaching_only_lesson_attachments_select on public.lesson_attachments;
create policy coaching_only_lesson_attachments_select
  on public.lesson_attachments
  as restrictive
  for select
  to public
  using ((select public.lesson_content_visible_to_caller(lesson_id)));

drop policy if exists coaching_only_lesson_tracks_select on public.lesson_tracks;
create policy coaching_only_lesson_tracks_select
  on public.lesson_tracks
  as restrictive
  for select
  to public
  using ((select public.lesson_content_visible_to_caller(lesson_id)));

create or replace function public.force_clear_lesson_requirement(
  p_target_user_id uuid,
  p_lesson_song_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_lesson_id uuid;
  v_song_id uuid;
  v_course_coaching boolean;
  v_is_admin boolean;
  v_existing_id uuid;
  v_already boolean;
begin
  if v_caller is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  if p_target_user_id is null or p_lesson_song_id is null then
    raise exception 'missing arguments' using errcode = '22023';
  end if;

  select p.is_admin
    into v_is_admin
  from public.profiles p
  where p.id = v_caller;

  if v_is_admin is null then
    raise exception 'caller profile missing' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.profiles target_profile where target_profile.id = p_target_user_id
  ) then
    raise exception 'target profile missing' using errcode = '22023';
  end if;

  select ls.lesson_id, ls.song_id, coalesce(c.coaching_only, false)
    into v_lesson_id, v_song_id, v_course_coaching
  from public.lesson_songs ls
  join public.lessons l on l.id = ls.lesson_id
  left join public.courses c on c.id = l.course_id
  where ls.id = p_lesson_song_id;

  if v_lesson_id is null then
    raise exception 'lesson task not found' using errcode = '22023';
  end if;

  if v_course_coaching is not true then
    raise exception 'force clear is only for coaching tasks' using errcode = '42501';
  end if;

  if v_is_admin is not true then
    if p_target_user_id <> v_caller or not public.caller_can_read_coaching_courses() then
      raise exception 'not allowed' using errcode = '42501';
    end if;
  end if;

  select progress.id, progress.is_completed
    into v_existing_id, v_already
  from public.user_lesson_requirements_progress progress
  where progress.user_id = p_target_user_id
    and progress.lesson_song_id = p_lesson_song_id
  limit 1;

  if v_existing_id is not null and v_already is true then
    return jsonb_build_object('ok', true, 'already_completed', true);
  end if;

  if v_existing_id is not null then
    update public.user_lesson_requirements_progress
    set
      is_completed = true,
      last_cleared_at = pg_catalog.now(),
      clear_source = 'force',
      cleared_by = v_caller
    where id = v_existing_id;
  else
    begin
      insert into public.user_lesson_requirements_progress (
        user_id,
        lesson_id,
        song_id,
        lesson_song_id,
        is_completed,
        last_cleared_at,
        clear_source,
        cleared_by
      ) values (
        p_target_user_id,
        v_lesson_id,
        v_song_id,
        p_lesson_song_id,
        true,
        pg_catalog.now(),
        'force',
        v_caller
      );
    exception
      when unique_violation then
        update public.user_lesson_requirements_progress
        set
          is_completed = true,
          last_cleared_at = pg_catalog.now(),
          clear_source = 'force',
          cleared_by = v_caller,
          lesson_song_id = p_lesson_song_id
        where user_id = p_target_user_id
          and lesson_id = v_lesson_id
          and (
            lesson_song_id = p_lesson_song_id
            or (v_song_id is not null and song_id = v_song_id)
          )
          and is_completed is not true;
    end;
  end if;

  return jsonb_build_object('ok', true, 'already_completed', false);
end;
$$;

create or replace function public.admin_lesson_requirement_progress(
  p_target_user_id uuid,
  p_lesson_id uuid
)
returns table (
  lesson_song_id uuid,
  is_completed boolean,
  clear_source text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.is_admin is true
  ) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  return query
  select progress.lesson_song_id, progress.is_completed, progress.clear_source
  from public.user_lesson_requirements_progress progress
  where progress.user_id = p_target_user_id
    and progress.lesson_id = p_lesson_id;
end;
$$;

revoke all on function public.force_clear_lesson_requirement(uuid, uuid) from public, anon, authenticated;
revoke all on function public.admin_lesson_requirement_progress(uuid, uuid) from public, anon, authenticated;
grant execute on function public.force_clear_lesson_requirement(uuid, uuid) to authenticated, service_role;
grant execute on function public.admin_lesson_requirement_progress(uuid, uuid) to authenticated, service_role;
