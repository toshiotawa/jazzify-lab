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
grant execute on function public.course_visible_to_caller(uuid) to authenticated, service_role;
grant execute on function public.lesson_content_visible_to_caller(uuid) to authenticated, service_role;
revoke execute on function public.course_visible_to_caller(uuid) from anon;
revoke execute on function public.lesson_content_visible_to_caller(uuid) from anon;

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

-- These policies read courses through the caller's RLS. A coaching course is
-- already hidden, so the exists() check fails closed without a uuid probe function.
drop policy if exists coaching_only_lessons_select on public.lessons;
create policy coaching_only_lessons_select
  on public.lessons
  as restrictive
  for select
  to public
  using (
    (select public.caller_can_read_coaching_courses())
    or course_id is null
    or exists (
      select 1
      from public.courses c
      where c.id = course_id
        and c.coaching_only is not true
    )
  );

drop policy if exists coaching_only_lesson_songs_select on public.lesson_songs;
create policy coaching_only_lesson_songs_select
  on public.lesson_songs
  as restrictive
  for select
  to public
  using (
    (select public.caller_can_read_coaching_courses())
    or exists (
      select 1
      from public.lessons l
      where l.id = lesson_id
        and (
          l.course_id is null
          or exists (
            select 1
            from public.courses c
            where c.id = l.course_id
              and c.coaching_only is not true
          )
        )
    )
  );

drop policy if exists coaching_only_lesson_videos_select on public.lesson_videos;
create policy coaching_only_lesson_videos_select
  on public.lesson_videos
  as restrictive
  for select
  to public
  using (
    (select public.caller_can_read_coaching_courses())
    or exists (
      select 1
      from public.lessons l
      where l.id = lesson_id
        and (
          l.course_id is null
          or exists (
            select 1
            from public.courses c
            where c.id = l.course_id
              and c.coaching_only is not true
          )
        )
    )
  );

drop policy if exists coaching_only_lesson_attachments_select on public.lesson_attachments;
create policy coaching_only_lesson_attachments_select
  on public.lesson_attachments
  as restrictive
  for select
  to public
  using (
    (select public.caller_can_read_coaching_courses())
    or exists (
      select 1
      from public.lessons l
      where l.id = lesson_id
        and (
          l.course_id is null
          or exists (
            select 1
            from public.courses c
            where c.id = l.course_id
              and c.coaching_only is not true
          )
        )
    )
  );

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
  v_course_coaching boolean;
  v_is_admin boolean;
  v_existing_id uuid;
  v_already boolean;
  v_updated integer := 0;
begin
  if v_caller is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if p_target_user_id is null or p_lesson_song_id is null then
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

  select ls.lesson_id, coalesce(c.coaching_only, false)
    into v_lesson_id, v_course_coaching
  from public.lesson_songs ls
  join public.lessons l on l.id = ls.lesson_id
  left join public.courses c on c.id = l.course_id
  where ls.id = p_lesson_song_id;

  if v_lesson_id is null then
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
        lesson_song_id,
        is_completed,
        last_cleared_at,
        clear_source,
        cleared_by
      ) values (
        p_target_user_id,
        v_lesson_id,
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
          cleared_by = v_caller
        where user_id = p_target_user_id
          and lesson_id = v_lesson_id
          and lesson_song_id = p_lesson_song_id
          and is_completed is not true;
        get diagnostics v_updated = row_count;
        if v_updated = 0 then
          return jsonb_build_object('ok', false, 'already_completed', false);
        end if;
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

-- Signup may set country. Rank and is_admin on that insert are forced to free/false
-- unless the caller is service_role, the SQL editor (no JWT), or an existing admin.
-- Billing webhooks use the service role key and keep updating rank.
create or replace function public.profile_coaching_privilege_change_allowed()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role text := coalesce((select auth.role()), '');
  v_uid uuid := (select auth.uid());
begin
  if v_role in ('service_role', 'supabase_admin') then
    return true;
  end if;
  if v_uid is null and v_role = '' then
    return true;
  end if;
  return exists (
    select 1
    from public.profiles p
    where p.id = v_uid
      and p.is_admin is true
  );
end;
$$;

create or replace function public.protect_profile_coaching_privileges()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.profile_coaching_privilege_change_allowed() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.is_admin := false;
    new.rank := 'free'::public.membership_rank;
    return new;
  end if;

  if new.is_admin is distinct from old.is_admin
     or new.rank is distinct from old.rank
     or new.country is distinct from old.country then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke all on function public.profile_coaching_privilege_change_allowed() from public, anon, authenticated;
revoke all on function public.protect_profile_coaching_privileges() from public, anon, authenticated;

drop trigger if exists profiles_coaching_privileges_guard on public.profiles;
create trigger profiles_coaching_privileges_guard
  before insert or update on public.profiles
  for each row
  execute function public.protect_profile_coaching_privileges();

-- A catalog row stays public unless a coaching-only course is its only lesson link.
-- Security definer is required: lesson_songs for those courses are hidden from the caller.
create or replace function public.lesson_song_stage_is_coaching_exclusive(
  p_kind text,
  p_stage_id text
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_coaching boolean;
  v_shared boolean;
begin
  if p_stage_id is null then
    return false;
  end if;

  if p_kind = 'video' then
    select exists (
      select 1
      from public.lesson_songs ls
      join public.lessons l on l.id = ls.lesson_id
      join public.courses c on c.id = l.course_id
      where ls.video_lesson_stage_id = p_stage_id::uuid
        and c.coaching_only is true
    ) into v_coaching;
    if v_coaching is not true then
      return false;
    end if;
    select exists (
      select 1
      from public.lesson_songs ls
      join public.lessons l on l.id = ls.lesson_id
      left join public.courses c on c.id = l.course_id
      where ls.video_lesson_stage_id = p_stage_id::uuid
        and coalesce(c.coaching_only, false) is not true
    ) into v_shared;
    return v_shared is not true;
  elsif p_kind = 'balloon' then
    select exists (
      select 1
      from public.lesson_songs ls
      join public.lessons l on l.id = ls.lesson_id
      join public.courses c on c.id = l.course_id
      where ls.balloon_rush_stage_id = p_stage_id::uuid
        and c.coaching_only is true
    ) into v_coaching;
    if v_coaching is not true then
      return false;
    end if;
    select exists (
      select 1
      from public.lesson_songs ls
      join public.lessons l on l.id = ls.lesson_id
      left join public.courses c on c.id = l.course_id
      where ls.balloon_rush_stage_id = p_stage_id::uuid
        and coalesce(c.coaching_only, false) is not true
    ) into v_shared;
    return v_shared is not true;
  elsif p_kind = 'ear' then
    select exists (
      select 1
      from public.lesson_songs ls
      join public.lessons l on l.id = ls.lesson_id
      join public.courses c on c.id = l.course_id
      where ls.ear_training_stage_id = p_stage_id::uuid
        and c.coaching_only is true
    ) into v_coaching;
    if v_coaching is not true then
      return false;
    end if;
    select exists (
      select 1
      from public.lesson_songs ls
      join public.lessons l on l.id = ls.lesson_id
      left join public.courses c on c.id = l.course_id
      where ls.ear_training_stage_id = p_stage_id::uuid
        and coalesce(c.coaching_only, false) is not true
    ) into v_shared;
    return v_shared is not true;
  elsif p_kind = 'ear_tutorial' then
    select exists (
      select 1
      from public.lesson_songs ls
      join public.lessons l on l.id = ls.lesson_id
      join public.courses c on c.id = l.course_id
      where ls.ear_training_tutorial_script_id = p_stage_id
        and c.coaching_only is true
    ) into v_coaching;
    if v_coaching is not true then
      return false;
    end if;
    select exists (
      select 1
      from public.lesson_songs ls
      join public.lessons l on l.id = ls.lesson_id
      left join public.courses c on c.id = l.course_id
      where ls.ear_training_tutorial_script_id = p_stage_id
        and coalesce(c.coaching_only, false) is not true
    ) into v_shared;
    return v_shared is not true;
  elsif p_kind = 'defense' then
    select exists (
      select 1
      from public.lesson_songs ls
      join public.lessons l on l.id = ls.lesson_id
      join public.courses c on c.id = l.course_id
      where ls.defense_stage_id = p_stage_id::uuid
        and c.coaching_only is true
    ) into v_coaching;
    if v_coaching is not true then
      return false;
    end if;
    select exists (
      select 1
      from public.lesson_songs ls
      join public.lessons l on l.id = ls.lesson_id
      left join public.courses c on c.id = l.course_id
      where ls.defense_stage_id = p_stage_id::uuid
        and coalesce(c.coaching_only, false) is not true
    ) into v_shared;
    return v_shared is not true;
  elsif p_kind = 'song' then
    select exists (
      select 1
      from public.lesson_songs ls
      join public.lessons l on l.id = ls.lesson_id
      join public.courses c on c.id = l.course_id
      where ls.song_id = p_stage_id::uuid
        and c.coaching_only is true
    ) into v_coaching;
    if v_coaching is not true then
      return false;
    end if;
    select exists (
      select 1
      from public.lesson_songs ls
      join public.lessons l on l.id = ls.lesson_id
      left join public.courses c on c.id = l.course_id
      where ls.song_id = p_stage_id::uuid
        and coalesce(c.coaching_only, false) is not true
    ) into v_shared;
    return v_shared is not true;
  elsif p_kind = 'training' then
    select exists (
      select 1
      from public.lesson_songs ls
      join public.lessons l on l.id = ls.lesson_id
      join public.courses c on c.id = l.course_id
      where ls.training_id = p_stage_id::uuid
        and c.coaching_only is true
    ) into v_coaching;
    if v_coaching is not true then
      return false;
    end if;
    select exists (
      select 1
      from public.lesson_songs ls
      join public.lessons l on l.id = ls.lesson_id
      left join public.courses c on c.id = l.course_id
      where ls.training_id = p_stage_id::uuid
        and coalesce(c.coaching_only, false) is not true
    ) into v_shared;
    return v_shared is not true;
  elsif p_kind = 'fantasy' then
    select exists (
      select 1
      from public.lesson_songs ls
      join public.lessons l on l.id = ls.lesson_id
      join public.courses c on c.id = l.course_id
      where ls.fantasy_stage_id = p_stage_id::uuid
        and c.coaching_only is true
    ) into v_coaching;
    if v_coaching is not true then
      return false;
    end if;
    select exists (
      select 1
      from public.lesson_songs ls
      join public.lessons l on l.id = ls.lesson_id
      left join public.courses c on c.id = l.course_id
      where ls.fantasy_stage_id = p_stage_id::uuid
        and coalesce(c.coaching_only, false) is not true
    ) into v_shared;
    return v_shared is not true;
  end if;

  return false;
end;
$$;

create or replace function public.coaching_catalog_row_visible(p_kind text, p_id text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_stage text;
begin
  if p_id is null or public.caller_can_read_coaching_courses() then
    return true;
  end if;

  if p_kind in ('video', 'balloon', 'ear', 'ear_tutorial', 'defense', 'song', 'training', 'fantasy') then
    return not public.lesson_song_stage_is_coaching_exclusive(p_kind, p_id);
  end if;

  if p_kind = 'ear_phrase' then
    select stage_id::text into v_stage from public.ear_training_phrases where id = p_id::uuid;
    return not public.lesson_song_stage_is_coaching_exclusive('ear', v_stage);
  elsif p_kind = 'ear_chord' then
    select ph.stage_id::text into v_stage
    from public.ear_training_phrase_chords ch
    join public.ear_training_phrases ph on ph.id = ch.phrase_id
    where ch.id = p_id::uuid;
    return not public.lesson_song_stage_is_coaching_exclusive('ear', v_stage);
  elsif p_kind = 'ear_composite_config' then
    select stage_id::text into v_stage
    from public.ear_training_composite_phrase_config
    where id = p_id::uuid;
    return not public.lesson_song_stage_is_coaching_exclusive('ear', v_stage);
  elsif p_kind = 'ear_adlib_config' then
    select stage_id::text into v_stage
    from public.ear_training_phrase_pair_adlib_config
    where id = p_id::uuid;
    return not public.lesson_song_stage_is_coaching_exclusive('ear', v_stage);
  elsif p_kind = 'adlib_group' then
    if not exists (
      select 1
      from public.ear_training_phrase_pair_adlib_steps st
      where st.pattern_group_id = p_id::uuid
    ) then
      return true;
    end if;
    return exists (
      select 1
      from public.ear_training_phrase_pair_adlib_steps st
      join public.ear_training_phrase_pair_adlib_config cfg on cfg.id = st.config_id
      where st.pattern_group_id = p_id::uuid
        and not public.lesson_song_stage_is_coaching_exclusive('ear', cfg.stage_id::text)
    );
  elsif p_kind = 'defense_phrase' then
    select stage_id::text into v_stage from public.defense_phrases where id = p_id::uuid;
    return not public.lesson_song_stage_is_coaching_exclusive('defense', v_stage);
  elsif p_kind = 'defense_chord' then
    select ph.stage_id::text into v_stage
    from public.defense_phrase_chords ch
    join public.defense_phrases ph on ph.id = ch.phrase_id
    where ch.id = p_id::uuid;
    return not public.lesson_song_stage_is_coaching_exclusive('defense', v_stage);
  end if;

  return true;
end;
$$;

revoke all on function public.lesson_song_stage_is_coaching_exclusive(text, text) from public, anon, authenticated;
revoke all on function public.coaching_catalog_row_visible(text, text) from public;
grant execute on function public.coaching_catalog_row_visible(text, text) to anon, authenticated, service_role;

do $$
declare
  spec record;
begin
  for spec in
    select *
    from (
      values
        ('video_lesson_stages', 'coaching_only_video_lesson_stages_select', 'video', 'id'),
        ('balloon_rush_stages', 'coaching_only_balloon_rush_stages_select', 'balloon', 'id'),
        ('balloon_rush_play_dialogues', 'coaching_only_balloon_rush_dialogues_select', 'balloon', 'stage_id'),
        ('ear_training_stages', 'coaching_only_ear_training_stages_select', 'ear', 'id'),
        ('ear_training_phrases', 'coaching_only_ear_training_phrases_select', 'ear', 'stage_id'),
        ('ear_training_phrase_notes', 'coaching_only_ear_training_phrase_notes_select', 'ear_phrase', 'phrase_id'),
        ('ear_training_phrase_chords', 'coaching_only_ear_training_phrase_chords_select', 'ear_phrase', 'phrase_id'),
        ('ear_training_phrase_demo_loops', 'coaching_only_ear_training_demo_loops_select', 'ear_phrase', 'phrase_id'),
        ('ear_training_phrase_chord_quotes', 'coaching_only_ear_training_chord_quotes_select', 'ear_chord', 'phrase_chord_id'),
        ('ear_training_chord_quiz_items', 'coaching_only_ear_training_chord_quiz_select', 'ear', 'stage_id'),
        ('ear_training_composite_phrase_config', 'coaching_only_ear_training_composite_config_select', 'ear', 'stage_id'),
        ('ear_training_composite_phrase_sources', 'coaching_only_ear_training_composite_sources_select', 'ear_composite_config', 'config_id'),
        ('ear_training_phrase_pair_adlib_config', 'coaching_only_ear_training_adlib_config_select', 'ear', 'stage_id'),
        ('ear_training_phrase_pair_adlib_steps', 'coaching_only_ear_training_adlib_steps_select', 'ear_adlib_config', 'config_id'),
        ('ear_training_adlib_pattern_groups', 'coaching_only_ear_training_adlib_groups_select', 'adlib_group', 'id'),
        ('ear_training_adlib_patterns', 'coaching_only_ear_training_adlib_patterns_select', 'adlib_group', 'group_id'),
        ('ear_training_tutorial_scripts', 'coaching_only_ear_training_tutorial_scripts_select', 'ear_tutorial', 'id'),
        ('defense_stages', 'coaching_only_defense_stages_select', 'defense', 'id'),
        ('defense_phrases', 'coaching_only_defense_phrases_select', 'defense', 'stage_id'),
        ('defense_phrase_chords', 'coaching_only_defense_phrase_chords_select', 'defense_phrase', 'phrase_id'),
        ('defense_phrase_chord_notes', 'coaching_only_defense_phrase_notes_select', 'defense_chord', 'chord_id'),
        ('songs', 'coaching_only_songs_select', 'song', 'id'),
        ('trainings', 'coaching_only_trainings_select', 'training', 'id'),
        ('fantasy_stages', 'coaching_only_fantasy_stages_select', 'fantasy', 'id')
    ) as t(table_name, policy_name, kind, id_column)
  loop
    execute format('drop policy if exists %I on public.%I', spec.policy_name, spec.table_name);
    execute format(
      'create policy %I on public.%I as restrictive for select to public using (public.coaching_catalog_row_visible(%L, %I::text))',
      spec.policy_name,
      spec.table_name,
      spec.kind,
      spec.id_column
    );
  end loop;
end $$;

-- Coaching lessons do not inherit clears from training_scores, defense_stage_clears,
-- or training goal sets that were earned on the same content in another course.
-- The task stays open until this lesson_song row is cleared by play or force clear.
create or replace function public.lesson_course_is_coaching_only(p_lesson_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.lessons as lesson
    join public.courses as course on course.id = lesson.course_id
    where lesson.id = p_lesson_id
      and course.coaching_only is true
  );
$$;

create or replace function public.apply_lesson_requirement_play_clear(
  p_user_id uuid,
  p_lesson_id uuid,
  p_lesson_song_id uuid,
  p_rank text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := current_date;
  v_existing_id uuid;
  v_clear_dates date[];
  v_clear_count integer;
  v_best_rank text;
begin
  select progress.id, progress.clear_dates, progress.clear_count, progress.best_rank
  into v_existing_id, v_clear_dates, v_clear_count, v_best_rank
  from public.user_lesson_requirements_progress as progress
  where progress.user_id = p_user_id
    and progress.lesson_id = p_lesson_id
    and progress.lesson_song_id = p_lesson_song_id
  limit 1;

  if v_existing_id is null then
    v_clear_dates := array[]::date[];
    v_clear_count := 0;
    v_best_rank := null;
  end if;

  if v_clear_dates is null then
    v_clear_dates := array[]::date[];
  end if;

  v_clear_count := greatest(coalesce(v_clear_count, 0), 1);
  if not (v_today = any(v_clear_dates)) then
    v_clear_dates := array_append(v_clear_dates, v_today);
  end if;

  v_best_rank := public.merge_lesson_requirement_best_rank(v_best_rank, p_rank);

  if v_existing_id is not null then
    update public.user_lesson_requirements_progress
    set
      clear_count = v_clear_count,
      clear_dates = v_clear_dates,
      best_rank = v_best_rank,
      last_cleared_at = now(),
      is_completed = true,
      lesson_song_id = p_lesson_song_id
    where id = v_existing_id;
  else
    insert into public.user_lesson_requirements_progress (
      user_id,
      lesson_id,
      lesson_song_id,
      clear_count,
      clear_dates,
      best_rank,
      last_cleared_at,
      is_completed
    ) values (
      p_user_id,
      p_lesson_id,
      p_lesson_song_id,
      v_clear_count,
      v_clear_dates,
      p_rank,
      now(),
      true
    );
  end if;
end;
$$;

create or replace function public.mark_shared_lesson_requirement_completed(
  p_user_id uuid,
  p_lesson_id uuid,
  p_lesson_song_id uuid,
  p_rank text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.lesson_course_is_coaching_only(p_lesson_id) then
    return;
  end if;

  perform public.apply_lesson_requirement_play_clear(
    p_user_id,
    p_lesson_id,
    p_lesson_song_id,
    p_rank
  );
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

revoke all on function public.lesson_course_is_coaching_only(uuid) from public, anon, authenticated;
revoke all on function public.apply_lesson_requirement_play_clear(uuid, uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.record_coaching_goal_set_lesson_clear(uuid) from public, anon, authenticated;
grant execute on function public.record_coaching_goal_set_lesson_clear(uuid) to authenticated, service_role;
