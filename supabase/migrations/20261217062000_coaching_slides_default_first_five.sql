-- Open published coaching lessons 1–5 for the existing course audience.
begin;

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

  -- Published lessons #1–5 are available without a grant or prior clears.
  if v_slide.order_index between 1 and 5 then
    return true;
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

commit;
