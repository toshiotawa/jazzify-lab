-- Coaching dedicated page: schema, banners, global access, RPCs, message storage.

-- ---------------------------------------------------------------------------
-- 1. Global coaching access (remove Japan-only gate on lesson catalog RLS helpers)
-- ---------------------------------------------------------------------------

create or replace function public.caller_can_read_coaching()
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
  );
$$;

create or replace function public.caller_can_read_coaching_courses()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.caller_can_read_coaching();
$$;

revoke all on function public.caller_can_read_coaching() from public;
grant execute on function public.caller_can_read_coaching() to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Dashboard coaching banners (DB-editable copy per platform/locale/audience)
-- ---------------------------------------------------------------------------

create table if not exists public.coaching_dashboard_banners (
  id uuid primary key default gen_random_uuid(),
  platform text not null check (platform in ('web', 'ios')),
  locale text not null check (locale in ('ja', 'en')),
  audience_state text not null check (audience_state in ('subscribed', 'unsubscribed')),
  badge_text text not null default '',
  title text not null,
  body text not null,
  action_label text not null,
  action_target text not null,
  is_published boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (platform, locale, audience_state)
);

create index if not exists coaching_dashboard_banners_published_idx
  on public.coaching_dashboard_banners (platform, locale, audience_state, is_published);

alter table public.coaching_dashboard_banners enable row level security;

drop policy if exists coaching_dashboard_banners_public_read on public.coaching_dashboard_banners;
create policy coaching_dashboard_banners_public_read on public.coaching_dashboard_banners
  for select using (is_published = true);

drop policy if exists coaching_dashboard_banners_admin_all on public.coaching_dashboard_banners;
create policy coaching_dashboard_banners_admin_all on public.coaching_dashboard_banners
  for all using (
    exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.is_admin is true
    )
  )
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.is_admin is true
    )
  );

grant select on public.coaching_dashboard_banners to anon, authenticated;
grant insert, update, delete on public.coaching_dashboard_banners to authenticated;

insert into public.coaching_dashboard_banners (
  platform, locale, audience_state, badge_text, title, body, action_label, action_target, is_published, sort_order
) values
  ('web', 'ja', 'subscribed', 'コーチング', '今日の練習へ', '2週間プランとスライド・メッセージはコーチングページから。', 'コーチングを開く →', 'coaching', true, 0),
  ('web', 'en', 'subscribed', 'Coaching', 'Open today''s practice', 'Your 2-week plan, slides, and messages live on the coaching page.', 'Open coaching →', 'coaching', true, 0),
  ('web', 'ja', 'unsubscribed', '個別コーチング', 'AIコーチングで毎日の練習を', '今日やることを指示します。詳細とお申し込みはこちら。', '詳細を見る →', 'coaching-info', true, 0),
  ('web', 'en', 'unsubscribed', 'Personal coaching', 'Daily guidance from your coach', 'Know exactly what to practice today. See plans and apply on the web.', 'Learn more →', 'coaching-info', true, 0),
  ('ios', 'ja', 'subscribed', 'コーチング', '今日の練習へ', '今日やること・スライド・メッセージはこちら。', 'コーチングを開く →', 'coaching', true, 0),
  ('ios', 'en', 'subscribed', 'Coaching', 'Today''s practice', 'Tasks, slides, and messages are on the coaching screen.', 'Open coaching →', 'coaching', true, 0),
  ('ios', 'ja', 'unsubscribed', '個別コーチング', 'Webからお申し込みください', 'コーチングオプションの契約・詳細は Jazzify 公式サイト（Web）からご利用いただけます。', '詳細を見る', 'https://jazzify.jp/', true, 0),
  ('ios', 'en', 'unsubscribed', 'Personal coaching', 'Apply on the web', 'Subscribe and read about coaching plans on the Jazzify website.', 'Learn more', 'https://en.jazzify.jp/', true, 0)
on conflict (platform, locale, audience_state) do nothing;

-- ---------------------------------------------------------------------------
-- 3. 14-day cycles, days, day tasks
-- ---------------------------------------------------------------------------

create table if not exists public.coaching_cycles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  cycle_number integer not null check (cycle_number > 0),
  title text not null default '',
  title_en text not null default '',
  goal_summary text not null default '',
  goal_summary_en text not null default '',
  start_date date not null,
  end_date date not null,
  status text not null default 'active' check (status in ('active', 'completed', 'upcoming')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, cycle_number)
);

create table if not exists public.coaching_days (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null references public.coaching_cycles (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  day_number integer not null check (day_number between 1 and 14),
  scheduled_date date not null,
  title text not null default '',
  title_en text not null default '',
  coach_message text not null default '',
  coach_message_en text not null default '',
  is_completed boolean not null default false,
  completed_at timestamptz,
  clear_source text check (clear_source is null or clear_source in ('play', 'force')),
  cleared_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (cycle_id, day_number)
);

create table if not exists public.coaching_day_tasks (
  id uuid primary key default gen_random_uuid(),
  day_id uuid not null references public.coaching_days (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  order_index integer not null default 0,
  task_type text not null check (
    task_type in (
      'slide',
      'text_report',
      'defense',
      'ear_training',
      'survival',
      'training',
      'training_goal_set',
      'balloon_rush',
      'video_lesson',
      'fantasy',
      'input_tutorial'
    )
  ),
  title text not null default '',
  title_en text not null default '',
  description text not null default '',
  description_en text not null default '',
  slide_id uuid,
  target_ref_id text,
  launch_config jsonb not null default '{}'::jsonb,
  clear_conditions jsonb not null default '{}'::jsonb,
  is_required boolean not null default true,
  is_completed boolean not null default false,
  completed_at timestamptz,
  clear_source text check (clear_source is null or clear_source in ('play', 'force')),
  best_rank text,
  completion_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists coaching_cycles_user_status_idx
  on public.coaching_cycles (user_id, status, start_date desc);
create index if not exists coaching_days_cycle_idx
  on public.coaching_days (cycle_id, day_number);
create index if not exists coaching_day_tasks_day_idx
  on public.coaching_day_tasks (day_id, order_index);

alter table public.coaching_cycles enable row level security;
alter table public.coaching_days enable row level security;
alter table public.coaching_day_tasks enable row level security;

drop policy if exists coaching_cycles_owner_read on public.coaching_cycles;
create policy coaching_cycles_owner_read on public.coaching_cycles
  for select to authenticated using (
    user_id = (select auth.uid())
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
  );

drop policy if exists coaching_cycles_admin_write on public.coaching_cycles;
create policy coaching_cycles_admin_write on public.coaching_cycles
  for all to authenticated using (
    exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
  )
  with check (
    exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
  );

drop policy if exists coaching_days_owner_read on public.coaching_days;
create policy coaching_days_owner_read on public.coaching_days
  for select to authenticated using (
    user_id = (select auth.uid())
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
  );

drop policy if exists coaching_days_admin_write on public.coaching_days;
create policy coaching_days_admin_write on public.coaching_days
  for all to authenticated using (
    exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
  )
  with check (
    exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
  );

drop policy if exists coaching_day_tasks_owner_read on public.coaching_day_tasks;
create policy coaching_day_tasks_owner_read on public.coaching_day_tasks
  for select to authenticated using (
    user_id = (select auth.uid())
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
  );

drop policy if exists coaching_day_tasks_admin_write on public.coaching_day_tasks;
create policy coaching_day_tasks_admin_write on public.coaching_day_tasks
  for all to authenticated using (
    exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
  )
  with check (
    exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
  );

grant select on public.coaching_cycles, public.coaching_days, public.coaching_day_tasks to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Slide courses & slides
-- ---------------------------------------------------------------------------

create table if not exists public.coaching_slide_courses (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  title_en text not null default '',
  description text not null default '',
  description_en text not null default '',
  order_index integer not null default 0,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.coaching_slides (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.coaching_slide_courses (id) on delete cascade,
  order_index integer not null default 1,
  title text not null,
  title_en text not null default '',
  blocks jsonb not null default '[]'::jsonb,
  quiz_questions jsonb not null default '[]'::jsonb,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (course_id, order_index)
);

create table if not exists public.coaching_user_slide_unlocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  course_id uuid not null references public.coaching_slide_courses (id) on delete cascade,
  max_unlocked_order integer not null default 0 check (max_unlocked_order >= 0),
  updated_at timestamptz not null default now(),
  unique (user_id, course_id)
);

create table if not exists public.coaching_user_slide_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  slide_id uuid not null references public.coaching_slides (id) on delete cascade,
  is_cleared boolean not null default false,
  cleared_at timestamptz,
  attempt_count integer not null default 0,
  last_correct_count integer,
  last_total_count integer,
  updated_at timestamptz not null default now(),
  unique (user_id, slide_id)
);

alter table public.coaching_slide_courses enable row level security;
alter table public.coaching_slides enable row level security;
alter table public.coaching_user_slide_unlocks enable row level security;
alter table public.coaching_user_slide_progress enable row level security;

drop policy if exists coaching_slide_courses_read on public.coaching_slide_courses;
create policy coaching_slide_courses_read on public.coaching_slide_courses
  for select to authenticated using (
  is_published = true and public.caller_can_read_coaching()
  or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
);

drop policy if exists coaching_slides_list_read on public.coaching_slides;
create policy coaching_slides_list_read on public.coaching_slides
  for select to authenticated using (
    (
      is_published = true
      and public.caller_can_read_coaching()
    )
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
  );

drop policy if exists coaching_slide_courses_admin_write on public.coaching_slide_courses;
create policy coaching_slide_courses_admin_write on public.coaching_slide_courses
  for all to authenticated using (
    exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
  )
  with check (
    exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
  );

drop policy if exists coaching_slides_admin_write on public.coaching_slides;
create policy coaching_slides_admin_write on public.coaching_slides
  for all to authenticated using (
    exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
  )
  with check (
    exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
  );

drop policy if exists coaching_user_slide_unlocks_owner on public.coaching_user_slide_unlocks;
create policy coaching_user_slide_unlocks_owner on public.coaching_user_slide_unlocks
  for select to authenticated using (
    user_id = (select auth.uid())
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
  );

drop policy if exists coaching_user_slide_unlocks_admin_write on public.coaching_user_slide_unlocks;
create policy coaching_user_slide_unlocks_admin_write on public.coaching_user_slide_unlocks
  for all to authenticated using (
    exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
  )
  with check (
    exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
  );

drop policy if exists coaching_user_slide_progress_owner on public.coaching_user_slide_progress;
create policy coaching_user_slide_progress_owner on public.coaching_user_slide_progress
  for select to authenticated using (
    user_id = (select auth.uid())
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
  );

drop policy if exists coaching_user_slide_progress_owner_insert on public.coaching_user_slide_progress;
create policy coaching_user_slide_progress_owner_insert on public.coaching_user_slide_progress
  for insert to authenticated with check (user_id = (select auth.uid()));

drop policy if exists coaching_user_slide_progress_owner_update on public.coaching_user_slide_progress;
create policy coaching_user_slide_progress_owner_update on public.coaching_user_slide_progress
  for update to authenticated using (user_id = (select auth.uid()));

revoke select on public.coaching_slides from authenticated;
grant select (id, course_id, order_index, title, title_en, is_published, created_at, updated_at)
  on public.coaching_slides to authenticated;
grant select on public.coaching_slide_courses,
  public.coaching_user_slide_unlocks, public.coaching_user_slide_progress to authenticated;

alter table public.coaching_day_tasks
  drop constraint if exists coaching_day_tasks_slide_id_fkey;
alter table public.coaching_day_tasks
  add constraint coaching_day_tasks_slide_id_fkey
  foreign key (slide_id) references public.coaching_slides (id) on delete set null;

-- ---------------------------------------------------------------------------
-- 5. Messages
-- ---------------------------------------------------------------------------

create table if not exists public.coaching_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  sender_role text not null check (sender_role in ('student', 'coach', 'ai')),
  body text not null default '',
  attachment_type text check (attachment_type is null or attachment_type in ('image', 'audio')),
  attachment_path text,
  attachment_name text,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists coaching_messages_thread_idx
  on public.coaching_messages (user_id, created_at desc);

alter table public.coaching_messages enable row level security;

drop policy if exists coaching_messages_thread_read on public.coaching_messages;
create policy coaching_messages_thread_read on public.coaching_messages
  for select to authenticated using (
    user_id = (select auth.uid())
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
  );

drop policy if exists coaching_messages_insert on public.coaching_messages;
create policy coaching_messages_insert on public.coaching_messages
  for insert to authenticated with check (
    (
      user_id = (select auth.uid())
      and sender_id = (select auth.uid())
      and sender_role = 'student'
    )
    or (
      exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
      and sender_role in ('coach', 'ai')
    )
  );

drop policy if exists coaching_messages_update_own on public.coaching_messages;
create policy coaching_messages_update_own on public.coaching_messages
  for update to authenticated using (
    sender_id = (select auth.uid())
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
  );

grant select, insert, update on public.coaching_messages to authenticated;

do $$
begin
  alter publication supabase_realtime add table public.coaching_messages;
exception
  when duplicate_object then null;
  when undefined_object then null;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. RPC: day task clear & force clear day
-- ---------------------------------------------------------------------------

create or replace function public.coaching_refresh_day_completion(p_day_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pending integer;
begin
  select count(*)::integer
    into v_pending
  from public.coaching_day_tasks t
  where t.day_id = p_day_id
    and t.is_required is true
    and t.is_completed is not true;

  if v_pending = 0 then
    update public.coaching_days d
    set
      is_completed = true,
      completed_at = coalesce(d.completed_at, pg_catalog.now()),
      updated_at = pg_catalog.now()
    where d.id = p_day_id
      and d.is_completed is not true;
  end if;
end;
$$;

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
  v_is_admin boolean;
  v_note text;
begin
  if v_caller is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select t.*
    into v_task
  from public.coaching_day_tasks t
  where t.id = p_task_id;

  if v_task.id is null then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  select p.is_admin into v_is_admin from public.profiles p where p.id = v_caller;

  if v_task.user_id <> v_caller and coalesce(v_is_admin, false) is not true then
    raise exception 'not allowed' using errcode = '42501';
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
  v_is_admin boolean;
begin
  if v_caller is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select d.* into v_day from public.coaching_days d where d.id = p_day_id;
  if v_day.id is null then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  select p.is_admin into v_is_admin from public.profiles p where p.id = v_caller;

  if v_day.user_id <> p_target_user_id then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  if coalesce(v_is_admin, false) is not true and p_target_user_id <> v_caller then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if not public.caller_can_read_coaching() and coalesce(v_is_admin, false) is not true then
    raise exception 'not allowed' using errcode = '42501';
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
  where d.id = p_day_id;

  return jsonb_build_object('ok', true, 'day_id', p_day_id);
end;
$$;

revoke all on function public.coaching_refresh_day_completion(uuid) from public;
revoke all on function public.record_coaching_day_task_clear(uuid, text, jsonb) from public;
revoke all on function public.force_clear_coaching_day(uuid, uuid) from public;
grant execute on function public.coaching_refresh_day_completion(uuid) to authenticated, service_role;
grant execute on function public.record_coaching_day_task_clear(uuid, text, jsonb) to authenticated, service_role;
grant execute on function public.force_clear_coaching_day(uuid, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 7. RPC: slides (strip answers) & quiz submit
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
  v_is_admin boolean := false;
  v_max_order integer := 0;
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

  select coalesce(u.max_unlocked_order, 0)
    into v_max_order
  from public.coaching_user_slide_unlocks u
  where u.user_id = p_user_id and u.course_id = v_slide.course_id;

  if v_slide.order_index > v_max_order then
    return false;
  end if;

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

create or replace function public.fetch_coaching_slide_detail(p_slide_id uuid)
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
begin
  if v_caller is null or not public.caller_can_read_coaching() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select s.* into v_slide from public.coaching_slides s where s.id = p_slide_id;
  if v_slide.id is null or v_slide.is_published is not true then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  if not public.coaching_slide_is_unlocked_for_user(v_caller, p_slide_id) then
    return jsonb_build_object('locked', true);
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

  return jsonb_build_object(
    'locked', false,
    'id', v_slide.id,
    'course_id', v_slide.course_id,
    'order_index', v_slide.order_index,
    'title', v_slide.title,
    'title_en', v_slide.title_en,
    'blocks', v_slide.blocks,
    'quiz_questions', v_questions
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

revoke all on function public.coaching_slide_is_unlocked_for_user(uuid, uuid) from public;
revoke all on function public.fetch_coaching_slide_detail(uuid) from public;
revoke all on function public.submit_coaching_slide_quiz(uuid, jsonb, uuid, boolean) from public;
grant execute on function public.coaching_slide_is_unlocked_for_user(uuid, uuid) to authenticated, service_role;
grant execute on function public.fetch_coaching_slide_detail(uuid) to authenticated, service_role;
grant execute on function public.submit_coaching_slide_quiz(uuid, jsonb, uuid, boolean) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 8. RPC: unsend message
-- ---------------------------------------------------------------------------

create or replace function public.unsend_coaching_message(p_message_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_msg public.coaching_messages%rowtype;
  v_is_admin boolean;
begin
  if v_caller is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select m.* into v_msg from public.coaching_messages m where m.id = p_message_id;
  if v_msg.id is null then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  select p.is_admin into v_is_admin from public.profiles p where p.id = v_caller;

  if v_msg.sender_id <> v_caller and coalesce(v_is_admin, false) is not true then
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

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.unsend_coaching_message(uuid) from public;
grant execute on function public.unsend_coaching_message(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 9. Private storage bucket for coaching message attachments
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'coaching-messages',
  'coaching-messages',
  false,
  20971520,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/x-m4a']::text[]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists coaching_messages_storage_select on storage.objects;
create policy coaching_messages_storage_select on storage.objects
  for select to authenticated using (
    bucket_id = 'coaching-messages'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
    )
  );

drop policy if exists coaching_messages_storage_insert on storage.objects;
create policy coaching_messages_storage_insert on storage.objects
  for insert to authenticated with check (
    bucket_id = 'coaching-messages'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists coaching_messages_storage_delete on storage.objects;
create policy coaching_messages_storage_delete on storage.objects
  for delete to authenticated using (
    bucket_id = 'coaching-messages'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
    )
  );