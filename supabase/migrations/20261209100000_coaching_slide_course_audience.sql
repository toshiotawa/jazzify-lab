-- Per-course audience override for coaching_slide_courses.
-- NULL inherits the global coaching_settings row (key = 'slide_courses_audience').
-- Effective audience = coalesce(course.audience, global_audience, 'admins_only').
-- Additive migration: keeps coaching_settings('slide_courses_audience') intact for older clients.

-- ---------------------------------------------------------------------------
-- 1. Additive column & least-privilege admin update grant
-- ---------------------------------------------------------------------------

alter table public.coaching_slide_courses
  add column if not exists audience text;

alter table public.coaching_slide_courses
  drop constraint if exists coaching_slide_courses_audience_check;

alter table public.coaching_slide_courses
  add constraint coaching_slide_courses_audience_check
  check (audience is null or audience in ('admins_only', 'subscribers'));

grant update (audience, updated_at) on public.coaching_slide_courses to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Effective audience helpers & menu gate RPC
-- ---------------------------------------------------------------------------

create or replace function public.coaching_slide_course_audience_visible(p_course_id uuid)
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
          public.caller_can_read_coaching()
          and exists (
            select 1
            from public.coaching_slide_courses c
            where c.id = p_course_id
              and c.is_published is true
              and coalesce(
                c.audience,
                (
                  select s.audience
                  from public.coaching_settings s
                  where s.key = 'slide_courses_audience'
                  limit 1
                ),
                'admins_only'
              ) = 'subscribers'
          )
        )
      )
  );
$$;

revoke all on function public.coaching_slide_course_audience_visible(uuid) from public, anon, authenticated;
grant execute on function public.coaching_slide_course_audience_visible(uuid) to authenticated, service_role;

create or replace function public.coaching_slide_catalog_visible_to_caller()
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
          public.caller_can_read_coaching()
          and exists (
            select 1
            from public.coaching_slide_courses c
            where c.is_published is true
              and coalesce(
                c.audience,
                (
                  select s.audience
                  from public.coaching_settings s
                  where s.key = 'slide_courses_audience'
                  limit 1
                ),
                'admins_only'
              ) = 'subscribers'
          )
        )
      )
  );
$$;

revoke all on function public.coaching_slide_catalog_visible_to_caller() from public, anon, authenticated;
grant execute on function public.coaching_slide_catalog_visible_to_caller() to authenticated, service_role;

-- Returns 'subscribers' if at least one published slide course is effectively
-- open to subscribers, otherwise 'admins_only'. Safe for any authenticated user
-- (including non-coaching members checking menu/banner/paywall visibility)
-- without exposing course metadata.
create or replace function public.fetch_coaching_slide_effective_audience()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when (select auth.uid()) is null then 'admins_only'
    when exists (
      select 1
      from public.coaching_slide_courses c
      where c.is_published is true
        and coalesce(
          c.audience,
          (
            select s.audience
            from public.coaching_settings s
            where s.key = 'slide_courses_audience'
            limit 1
          ),
          'admins_only'
        ) = 'subscribers'
    ) then 'subscribers'
    else 'admins_only'
  end;
$$;

revoke all on function public.fetch_coaching_slide_effective_audience() from public, anon, authenticated;
grant execute on function public.fetch_coaching_slide_effective_audience() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. RLS policies (superseding 20261205151000 & 20261205170000)
-- ---------------------------------------------------------------------------

drop policy if exists coaching_slide_courses_read on public.coaching_slide_courses;
create policy coaching_slide_courses_read on public.coaching_slide_courses
  for select to authenticated using (
    exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.is_admin is true
    )
    or (
      is_published is true
      and (
        public.coaching_slide_course_audience_visible(id)
        or (
          slug = 'onboarding-questionnaire'
          and public.caller_can_read_coaching()
        )
      )
    )
  );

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
        public.coaching_slide_course_audience_visible(coaching_slides.course_id)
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

-- ---------------------------------------------------------------------------
-- 4. Unlock helper (superseding 20261205170000:233-342, preserving C-3 grants)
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
  v_course_published boolean := false;
  v_course_audience text := null;
  v_effective_audience text := 'admins_only';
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

  select c.slug, coalesce(c.is_published, false), c.audience
    into v_course_slug, v_course_published, v_course_audience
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

  select coalesce(
    v_course_audience,
    (
      select s.audience
      from public.coaching_settings s
      where s.key = 'slide_courses_audience'
      limit 1
    ),
    'admins_only'
  )
    into v_effective_audience;

  if v_effective_audience <> 'subscribers' then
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

revoke all on function public.coaching_slide_is_unlocked_for_user(uuid, uuid) from public, anon, authenticated;
grant execute on function public.coaching_slide_is_unlocked_for_user(uuid, uuid) to service_role;
