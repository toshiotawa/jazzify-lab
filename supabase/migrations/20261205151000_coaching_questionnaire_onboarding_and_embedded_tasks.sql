-- Coaching updates:
-- 1. Questionnaire slides (choice + free text, append-only responses, completion = clear)
-- 2. Embedded game tasks inside slides (per-task or per-slide progress, clear requirement)
-- 3. Onboarding automation on coaching activation / reactivation (block 1 day 1 = contract date, initial questionnaire task, welcome messages)
-- 4. Automatic default "Today's practice note" (text_report) task for every coaching day
-- 5. User-timezone midnight unlock consistency (remove JST-only fallback for non-JP users)

-- ---------------------------------------------------------------------------
-- 1. Schema additions
-- ---------------------------------------------------------------------------

alter table public.coaching_slides
  add column if not exists questionnaire_questions jsonb not null default '[]'::jsonb;

create table if not exists public.coaching_questionnaire_responses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  slide_id uuid not null references public.coaching_slides (id) on delete cascade,
  coaching_task_id uuid references public.coaching_day_tasks (id) on delete set null,
  answers jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists coaching_questionnaire_responses_user_slide_idx
  on public.coaching_questionnaire_responses (user_id, slide_id, created_at desc);

create index if not exists coaching_questionnaire_responses_task_idx
  on public.coaching_questionnaire_responses (coaching_task_id)
  where coaching_task_id is not null;

alter table public.coaching_questionnaire_responses enable row level security;

drop policy if exists coaching_questionnaire_responses_owner_read on public.coaching_questionnaire_responses;
create policy coaching_questionnaire_responses_owner_read on public.coaching_questionnaire_responses
  for select to authenticated using (
    user_id = (select auth.uid())
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
  );

grant select on public.coaching_questionnaire_responses to authenticated;

create table if not exists public.coaching_slide_embedded_task_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  slide_id uuid not null references public.coaching_slides (id) on delete cascade,
  block_id text not null,
  coaching_task_id uuid references public.coaching_day_tasks (id) on delete cascade,
  is_completed boolean not null default false,
  completed_at timestamptz,
  best_rank text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists coaching_slide_embedded_task_progress_slide_unique
  on public.coaching_slide_embedded_task_progress (user_id, slide_id, block_id)
  where coaching_task_id is null;

create unique index if not exists coaching_slide_embedded_task_progress_task_unique
  on public.coaching_slide_embedded_task_progress (user_id, slide_id, block_id, coaching_task_id)
  where coaching_task_id is not null;

create index if not exists coaching_slide_embedded_task_progress_lookup_idx
  on public.coaching_slide_embedded_task_progress (user_id, slide_id, coaching_task_id);

alter table public.coaching_slide_embedded_task_progress enable row level security;

drop policy if exists coaching_slide_embedded_task_progress_owner_read on public.coaching_slide_embedded_task_progress;
create policy coaching_slide_embedded_task_progress_owner_read on public.coaching_slide_embedded_task_progress
  for select to authenticated using (
    user_id = (select auth.uid())
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
  );

grant select on public.coaching_slide_embedded_task_progress to authenticated;

create table if not exists public.coaching_user_slide_direct_unlocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  slide_id uuid not null references public.coaching_slides (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, slide_id)
);

alter table public.coaching_user_slide_direct_unlocks enable row level security;

drop policy if exists coaching_user_slide_direct_unlocks_owner_read on public.coaching_user_slide_direct_unlocks;
create policy coaching_user_slide_direct_unlocks_owner_read on public.coaching_user_slide_direct_unlocks
  for select to authenticated using (
    user_id = (select auth.uid())
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
  );

drop policy if exists coaching_user_slide_direct_unlocks_admin_write on public.coaching_user_slide_direct_unlocks;
create policy coaching_user_slide_direct_unlocks_admin_write on public.coaching_user_slide_direct_unlocks
  for all to authenticated using (
    exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
  )
  with check (
    exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
  );

grant select on public.coaching_user_slide_direct_unlocks to authenticated;
grant insert, update, delete on public.coaching_user_slide_direct_unlocks to authenticated;

create table if not exists public.coaching_onboarding_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  trigger_key text not null unique,
  cycle_id uuid references public.coaching_cycles (id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.coaching_onboarding_runs enable row level security;

drop policy if exists coaching_onboarding_runs_admin_read on public.coaching_onboarding_runs;
create policy coaching_onboarding_runs_admin_read on public.coaching_onboarding_runs
  for select to authenticated using (
    exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
  );

-- ---------------------------------------------------------------------------
-- 2. User-timezone local today (non-JP fallback = UTC, not JST)
-- ---------------------------------------------------------------------------

create or replace function public.coaching_user_local_today(p_user_id uuid)
returns date
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tz text;
begin
  select coalesce(
    nullif(btrim(p.timezone), ''),
    case upper(coalesce(p.country, ''))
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
    end
  )
    into v_tz
  from public.profiles p
  where p.id = p_user_id;

  v_tz := coalesce(nullif(v_tz, ''), 'UTC');

  begin
    return (pg_catalog.now() at time zone v_tz)::date;
  exception
    when others then
      return (pg_catalog.now() at time zone 'UTC')::date;
  end;
end;
$$;

revoke all on function public.coaching_user_local_today(uuid) from public;
grant execute on function public.coaching_user_local_today(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Default "Today's practice note" (text_report) trigger on coaching_days
-- ---------------------------------------------------------------------------

create or replace function public.coaching_ensure_day_text_report()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.coaching_day_tasks t
    where t.day_id = new.id
      and t.task_type = 'text_report'
  ) then
    insert into public.coaching_day_tasks (
      day_id,
      user_id,
      order_index,
      task_type,
      title,
      title_en,
      description,
      description_en,
      launch_config,
      is_required,
      is_completed,
      completed_at,
      clear_source
    ) values (
      new.id,
      new.user_id,
      999,
      'text_report',
      '今日の練習メモ',
      'Today''s practice note',
      '',
      '',
      jsonb_build_object('autoDefault', true),
      true,
      coalesce(new.is_completed, false),
      case when coalesce(new.is_completed, false) then coalesce(new.completed_at, pg_catalog.now()) else null end,
      case when coalesce(new.is_completed, false) then coalesce(new.clear_source, 'force') else null end
    );
  end if;
  return new;
end;
$$;

drop trigger if exists coaching_days_ensure_text_report on public.coaching_days;
create trigger coaching_days_ensure_text_report
  after insert on public.coaching_days
  for each row execute function public.coaching_ensure_day_text_report();

create or replace function public.coaching_dedupe_default_text_report()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.task_type = 'text_report' and coalesce((new.launch_config ->> 'autoDefault')::boolean, false) is not true then
    delete from public.coaching_day_tasks t
    where t.day_id = new.day_id
      and t.task_type = 'text_report'
      and t.is_completed is not true
      and coalesce((t.launch_config ->> 'autoDefault')::boolean, false) is true;
  end if;
  return new;
end;
$$;

drop trigger if exists coaching_day_tasks_dedupe_default_text_report on public.coaching_day_tasks;
create trigger coaching_day_tasks_dedupe_default_text_report
  before insert on public.coaching_day_tasks
  for each row execute function public.coaching_dedupe_default_text_report();

-- Backfill missing text_report for existing incomplete coaching days
insert into public.coaching_day_tasks (
  day_id,
  user_id,
  order_index,
  task_type,
  title,
  title_en,
  description,
  description_en,
  launch_config,
  is_required
)
select
  d.id,
  d.user_id,
  999,
  'text_report',
  '今日の練習メモ',
  'Today''s practice note',
  '',
  '',
  jsonb_build_object('autoDefault', true),
  true
from public.coaching_days d
where d.is_completed is not true
  and not exists (
    select 1
    from public.coaching_day_tasks t
    where t.day_id = d.id
      and t.task_type = 'text_report'
  );

-- ---------------------------------------------------------------------------
-- 4. Seed: Initial Questionnaire slide course & slide
-- ---------------------------------------------------------------------------

insert into public.coaching_slide_courses (
  slug, title, title_en, description, description_en, order_index, is_published
) values (
  'onboarding-questionnaire',
  'はじめる前に',
  'Getting Started',
  'あなたの目標や練習環境を共有して、最初の14日間プランを作るためのアンケートです。',
  'Share your goals and practice setup so we can build your first 14-day plan.',
  0,
  true
)
on conflict (slug) do update
set
  title = excluded.title,
  title_en = excluded.title_en,
  description = excluded.description,
  description_en = excluded.description_en,
  order_index = excluded.order_index,
  is_published = true,
  updated_at = pg_catalog.now();

insert into public.coaching_slides (
  course_id,
  order_index,
  title,
  title_en,
  blocks,
  quiz_questions,
  questionnaire_questions,
  is_published
)
select
  c.id,
  1,
  '初回アンケート',
  'Initial Questionnaire',
  jsonb_build_array(
    jsonb_build_object(
      'type', 'text',
      'text', E'コーチングへようこそ！\nあなたに合った14日間ブロックの練習プランや中長期の目標を一緒に考えるために、現在の楽器・経験・練習環境・目標を教えてください。\n\n回答は何度でも送信でき、過去の回答も残ります。入力して送信するとクリアになります。',
      'text_en', E'Welcome to Personal Coaching!\nTo tailor your 14-day practice plan and longer-term goals, please tell us about your instrument, experience, practice setup, and goals.\n\nYou can submit this questionnaire as many times as you like—previous responses are kept. Submitting completes this slide.'
    )
  ),
  '[]'::jsonb,
  jsonb_build_array(
    jsonb_build_object(
      'id', 'instrument',
      'type', 'single_choice',
      'required', true,
      'prompt', '主に練習している楽器は何ですか？',
      'prompt_en', 'What is your primary instrument?',
      'options', jsonb_build_array(
        jsonb_build_object('id', 'piano', 'label', 'ピアノ / キーボード', 'label_en', 'Piano / Keyboard'),
        jsonb_build_object('id', 'guitar', 'label', 'ギター', 'label_en', 'Guitar'),
        jsonb_build_object('id', 'wind', 'label', '管楽器（サックス・トランペット等）', 'label_en', 'Wind / Brass (Sax, Trumpet, etc.)'),
        jsonb_build_object('id', 'bass', 'label', 'ベース', 'label_en', 'Bass'),
        jsonb_build_object('id', 'vocal', 'label', 'ボーカル', 'label_en', 'Vocals'),
        jsonb_build_object('id', 'other', 'label', 'その他', 'label_en', 'Other')
      )
    ),
    jsonb_build_object(
      'id', 'experience',
      'type', 'single_choice',
      'required', true,
      'prompt', '現在のジャズ・音楽の経験に近いものはどれですか？',
      'prompt_en', 'Which best describes your current jazz/music experience?',
      'options', jsonb_build_array(
        jsonb_build_object('id', 'beginner', 'label', '楽器を始めたばかり・コードもこれから', 'label_en', 'Just starting out with my instrument and chords'),
        jsonb_build_object('id', 'classic_or_pop', 'label', '楽譜やポップス経験はあるがジャズは初めて', 'label_en', 'Classical/pop background, new to jazz'),
        jsonb_build_object('id', 'basic_jazz', 'label', 'コードやII-V-Iの基礎は少しわかる', 'label_en', 'Know some chords and II–V–I basics'),
        jsonb_build_object('id', 'session', 'label', 'セッション経験あり・アドリブや伴奏を磨きたい', 'label_en', 'Jam session experience, want to refine improvisation/comping')
      )
    ),
    jsonb_build_object(
      'id', 'daily_practice_time',
      'type', 'single_choice',
      'required', true,
      'prompt', '1日に取れる練習時間の目安を教えてください。',
      'prompt_en', 'About how much time can you practice per day?',
      'options', jsonb_build_array(
        jsonb_build_object('id', '15m', 'label', '15分くらい', 'label_en', 'Around 15 minutes'),
        jsonb_build_object('id', '30m', 'label', '30分くらい', 'label_en', 'Around 30 minutes'),
        jsonb_build_object('id', '60m_plus', 'label', '1時間以上', 'label_en', '1 hour or more'),
        jsonb_build_object('id', 'varies', 'label', '日によってバラバラ（週末中心など）', 'label_en', 'Varies by day (e.g. mostly weekends)')
      )
    ),
    jsonb_build_object(
      'id', 'sound_environment',
      'type', 'single_choice',
      'required', true,
      'prompt', '音を出せる練習環境について教えてください。',
      'prompt_en', 'What is your sound / instrument environment like?',
      'options', jsonb_build_array(
        jsonb_build_object('id', 'always', 'label', 'ほぼ毎日楽器の音を出せる', 'label_en', 'Can play out loud almost every day'),
        jsonb_build_object('id', 'headphones_midi', 'label', 'ヘッドホンやMIDIキーボード中心', 'label_en', 'Mostly headphones or MIDI keyboard'),
        jsonb_build_object('id', 'specific_days', 'label', '特定の曜日だけ音を出せる', 'label_en', 'Can only play out loud on certain days'),
        jsonb_build_object('id', 'mostly_silent', 'label', '音を出せない日が多い', 'label_en', 'Many days without being able to make sound')
      )
    ),
    jsonb_build_object(
      'id', 'short_term_goal',
      'type', 'textarea',
      'required', true,
      'prompt', 'まず最初の14日間〜数ヶ月でできるようになりたいことを教えてください。',
      'prompt_en', 'What would you like to achieve in the first 14 days to a few months?',
      'placeholder', '例：枯葉のコード進行を両手で弾けるようになりたい、II-V-Iのアドリブの入口をつかみたい など',
      'placeholder_en', 'e.g., Comp smoothly through Autumn Leaves, get comfortable with II–V–I phrases, etc.'
    ),
    jsonb_build_object(
      'id', 'long_term_goal',
      'type', 'textarea',
      'required', false,
      'prompt', '長期的な目標や、憧れの曲・ミュージシャンがあれば教えてください（任意）。',
      'prompt_en', 'Any long-term goals, favorite tunes, or musicians you admire? (Optional)',
      'placeholder', '例：ジャムセッションに参加したい、ビル・エヴァンス風のボイシングを弾きたい など',
      'placeholder_en', 'e.g., Play at local jam sessions, learn Bill Evans-style voicings, etc.'
    ),
    jsonb_build_object(
      'id', 'schedule_requests',
      'type', 'textarea',
      'required', false,
      'prompt', '曜日ごとのご希望や、事前に伝えておきたいことがあれば書いてください（任意）。',
      'prompt_en', 'Any schedule requests or notes for your plan? (Optional)',
      'placeholder', '例：水曜と日曜だけ音を出せるので、その日に演奏課題を入れてほしい など',
      'placeholder_en', 'e.g., I can only play out loud on Wed/Sun, so please put playing tasks on those days.'
    )
  ),
  true
from public.coaching_slide_courses c
where c.slug = 'onboarding-questionnaire'
  and not exists (
    select 1
    from public.coaching_slides s
    where s.course_id = c.id
      and s.order_index = 1
  );

-- ---------------------------------------------------------------------------
-- 5. Slide visibility, unlock, embedded-task & questionnaire helpers / RPCs
-- ---------------------------------------------------------------------------

drop policy if exists coaching_slide_courses_read on public.coaching_slide_courses;
create policy coaching_slide_courses_read on public.coaching_slide_courses
  for select to authenticated using (
    (
      public.coaching_slide_catalog_visible_to_caller()
      and (
        is_published is true
        or exists (
          select 1 from public.profiles p
          where p.id = (select auth.uid()) and p.is_admin is true
        )
      )
    )
    or (
      is_published is true
      and slug = 'onboarding-questionnaire'
      and public.caller_can_read_coaching()
    )
  );

drop policy if exists coaching_slides_list_read on public.coaching_slides;
create policy coaching_slides_list_read on public.coaching_slides
  for select to authenticated using (
    (
      public.coaching_slide_catalog_visible_to_caller()
      and (
        is_published is true
        or exists (
          select 1 from public.profiles p
          where p.id = (select auth.uid()) and p.is_admin is true
        )
      )
    )
    or (
      is_published is true
      and public.caller_can_read_coaching()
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

  select c.slug into v_course_slug
  from public.coaching_slide_courses c
  where c.id = v_slide.course_id;

  -- Onboarding questionnaire is always unlocked for active coaching subscribers
  if v_course_slug = 'onboarding-questionnaire' then
    return true;
  end if;

  -- Direct pinpoint unlock (e.g. unlock #50 alone without unlocking #1-#49)
  if exists (
    select 1
    from public.coaching_user_slide_direct_unlocks du
    where du.user_id = p_user_id
      and du.slide_id = p_slide_id
  ) then
    return true;
  end if;

  -- Any slide assigned in a reachable practice-plan day is unlocked directly
  if exists (
    select 1
    from public.coaching_day_tasks t
    join public.coaching_days d on d.id = t.day_id
    where t.user_id = p_user_id
      and t.slide_id = p_slide_id
      and d.scheduled_date <= public.coaching_user_local_today(p_user_id)
  ) then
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

-- Practice plan tasks may target any published slide (e.g. #50) even when
-- sequential slide-tab unlocks have not reached it yet.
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
begin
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
        where s.id = p_slide_id
          and s.is_published is true
      ) then
      return true;
    end if;
    return false;
  end if;

  return public.coaching_slide_is_unlocked_for_user(p_user_id, p_slide_id);
end;
$$;

revoke all on function public.coaching_can_access_slide(uuid, uuid, uuid) from public;
grant execute on function public.coaching_can_access_slide(uuid, uuid, uuid) to authenticated, service_role;

create or replace function public.coaching_slide_pending_embedded_task_ids(
  p_user_id uuid,
  p_slide_id uuid,
  p_coaching_task_id uuid default null
)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  with required_blocks as (
    select nullif(btrim(elem ->> 'id'), '') as block_id
    from public.coaching_slides s,
      lateral jsonb_array_elements(coalesce(s.blocks, '[]'::jsonb)) as elem
    where s.id = p_slide_id
      and elem ->> 'type' = 'game_task'
      and coalesce((elem ->> 'required')::boolean, true) is true
      and nullif(btrim(elem ->> 'id'), '') is not null
  ),
  completed_blocks as (
    select p.block_id
    from public.coaching_slide_embedded_task_progress p
    where p.user_id = p_user_id
      and p.slide_id = p_slide_id
      and p.is_completed is true
      and (
        (p_coaching_task_id is null and p.coaching_task_id is null)
        or (p_coaching_task_id is not null and p.coaching_task_id = p_coaching_task_id)
      )
  )
  select coalesce(array_agg(r.block_id), array[]::text[])
  from required_blocks r
  where not exists (
    select 1 from completed_blocks c where c.block_id = r.block_id
  );
$$;

revoke all on function public.coaching_slide_pending_embedded_task_ids(uuid, uuid, uuid) from public;
grant execute on function public.coaching_slide_pending_embedded_task_ids(uuid, uuid, uuid) to authenticated, service_role;

drop function if exists public.fetch_coaching_slide_detail(uuid);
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
  v_task_ok boolean := false;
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

  select count(*)::integer, max(r.created_at)
    into v_submission_count, v_latest_submitted_at
  from public.coaching_questionnaire_responses r
  where r.user_id = v_caller
    and r.slide_id = p_slide_id;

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
    'questionnaire_submission_count', v_submission_count,
    'latest_questionnaire_submitted_at', v_latest_submitted_at
  );
end;
$$;

revoke all on function public.fetch_coaching_slide_detail(uuid, uuid) from public;
grant execute on function public.fetch_coaching_slide_detail(uuid, uuid) to authenticated, service_role;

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
  v_pending_embedded text[] := array[]::text[];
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

  v_pending_embedded := public.coaching_slide_pending_embedded_task_ids(v_caller, p_slide_id, p_coaching_task_id);
  v_should_clear := (v_all_correct or coalesce(p_mark_cleared, false) is true)
    and coalesce(array_length(v_pending_embedded, 1), 0) = 0;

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

    if p_coaching_task_id is not null and v_task.id is not null then
      perform public.record_coaching_day_task_clear(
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
    'pending_embedded_task_ids', to_jsonb(v_pending_embedded)
  );
end;
$$;

revoke all on function public.submit_coaching_slide_quiz(uuid, jsonb, uuid, boolean) from public;
grant execute on function public.submit_coaching_slide_quiz(uuid, jsonb, uuid, boolean) to authenticated, service_role;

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
  v_slide public.coaching_slides%rowtype;
  v_task public.coaching_day_tasks%rowtype;
  v_q jsonb;
  v_qid text;
  v_qtype text;
  v_required boolean;
  v_val jsonb;
  v_i integer;
  v_total integer;
  v_response_id uuid;
  v_pending_embedded text[] := array[]::text[];
  v_cleared boolean := false;
begin
  if v_caller is null or not public.caller_can_read_coaching() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if not public.coaching_can_access_slide(v_caller, p_slide_id, p_coaching_task_id) then
    raise exception 'not allowed' using errcode = '42501';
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

  select s.* into v_slide from public.coaching_slides s where s.id = p_slide_id and s.is_published is true;
  if v_slide.id is null then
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
    v_required := coalesce((v_q ->> 'required')::boolean, false);
    if v_required and v_qid is not null then
      v_val := coalesce(p_answers, '{}'::jsonb) -> v_qid;
      if v_val is null or v_val = 'null'::jsonb then
        raise exception 'missing required answer: %', v_qid using errcode = '22023';
      end if;
      if v_qtype = 'multi_choice' then
        if jsonb_typeof(v_val) <> 'array' or jsonb_array_length(v_val) = 0 then
          raise exception 'missing required answer: %', v_qid using errcode = '22023';
        end if;
      else
        if btrim(coalesce(coalesce(p_answers, '{}'::jsonb) ->> v_qid, '')) = '' then
          raise exception 'missing required answer: %', v_qid using errcode = '22023';
        end if;
      end if;
    end if;
  end loop;

  -- Append-only insert (never overwrites previous responses)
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

  v_pending_embedded := public.coaching_slide_pending_embedded_task_ids(v_caller, p_slide_id, p_coaching_task_id);
  v_cleared := coalesce(array_length(v_pending_embedded, 1), 0) = 0;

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
    v_cleared,
    case when v_cleared then pg_catalog.now() else null end,
    1,
    pg_catalog.now()
  )
  on conflict (user_id, slide_id) do update
  set attempt_count = public.coaching_user_slide_progress.attempt_count + 1,
      is_cleared = public.coaching_user_slide_progress.is_cleared or excluded.is_cleared,
      cleared_at = case
        when public.coaching_user_slide_progress.is_cleared then public.coaching_user_slide_progress.cleared_at
        when excluded.is_cleared then pg_catalog.now()
        else null
      end,
      updated_at = pg_catalog.now();

  if v_cleared and p_coaching_task_id is not null and v_task.id is not null then
    perform public.record_coaching_day_task_clear(
      p_coaching_task_id,
      'done',
      jsonb_build_object('questionnaire_response_id', v_response_id)
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'response_id', v_response_id,
    'cleared', v_cleared,
    'pending_embedded_task_ids', to_jsonb(v_pending_embedded)
  );
end;
$$;

revoke all on function public.submit_coaching_slide_questionnaire(uuid, jsonb, uuid) from public;
grant execute on function public.submit_coaching_slide_questionnaire(uuid, jsonb, uuid) to authenticated, service_role;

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
  v_slide public.coaching_slides%rowtype;
  v_task public.coaching_day_tasks%rowtype;
  v_block_exists boolean := false;
  v_pending_embedded text[] := array[]::text[];
  v_quiz_count integer := 0;
  v_questionnaire_count integer := 0;
  v_questionnaire_answered boolean := false;
  v_slide_cleared boolean := false;
begin
  if v_caller is null or not public.caller_can_read_coaching() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if not public.coaching_can_access_slide(v_caller, p_slide_id, p_coaching_task_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if nullif(btrim(coalesce(p_block_id, '')), '') is null then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  select s.* into v_slide from public.coaching_slides s where s.id = p_slide_id and s.is_published is true;
  if v_slide.id is null then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  select exists (
    select 1
    from jsonb_array_elements(coalesce(v_slide.blocks, '[]'::jsonb)) as elem
    where elem ->> 'type' = 'game_task'
      and elem ->> 'id' = p_block_id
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
      v_caller, p_slide_id, p_block_id, p_coaching_task_id, true, pg_catalog.now(), nullif(btrim(p_rank), ''), pg_catalog.now()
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
      v_caller, p_slide_id, p_block_id, null, true, pg_catalog.now(), nullif(btrim(p_rank), ''), pg_catalog.now()
    )
    on conflict (user_id, slide_id, block_id) where coaching_task_id is null
    do update set
      is_completed = true,
      completed_at = coalesce(public.coaching_slide_embedded_task_progress.completed_at, pg_catalog.now()),
      best_rank = coalesce(excluded.best_rank, public.coaching_slide_embedded_task_progress.best_rank),
      updated_at = pg_catalog.now();
  end if;

  v_pending_embedded := public.coaching_slide_pending_embedded_task_ids(v_caller, p_slide_id, p_coaching_task_id);
  v_quiz_count := coalesce(jsonb_array_length(v_slide.quiz_questions), 0);
  v_questionnaire_count := coalesce(jsonb_array_length(v_slide.questionnaire_questions), 0);

  if coalesce(array_length(v_pending_embedded, 1), 0) = 0 then
    if v_quiz_count = 0 and v_questionnaire_count = 0 then
      v_slide_cleared := true;
    elsif v_quiz_count = 0 and v_questionnaire_count > 0 then
      select exists (
        select 1
        from public.coaching_questionnaire_responses r
        where r.user_id = v_caller
          and r.slide_id = p_slide_id
          and (p_coaching_task_id is null or r.coaching_task_id = p_coaching_task_id)
      ) into v_questionnaire_answered;
      v_slide_cleared := v_questionnaire_answered;
    end if;
  end if;

  if v_slide_cleared then
    insert into public.coaching_user_slide_progress (
      user_id, slide_id, is_cleared, cleared_at, attempt_count, updated_at
    ) values (
      v_caller, p_slide_id, true, pg_catalog.now(), 1, pg_catalog.now()
    )
    on conflict (user_id, slide_id) do update
    set is_cleared = true,
        cleared_at = coalesce(public.coaching_user_slide_progress.cleared_at, pg_catalog.now()),
        updated_at = pg_catalog.now();

    if p_coaching_task_id is not null and v_task.id is not null then
      perform public.record_coaching_day_task_clear(
        p_coaching_task_id,
        coalesce(nullif(btrim(p_rank), ''), 'S'),
        jsonb_build_object('embedded_block_id', p_block_id)
      );
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'block_id', p_block_id,
    'slide_cleared', v_slide_cleared,
    'pending_embedded_task_ids', to_jsonb(v_pending_embedded)
  );
end;
$$;

revoke all on function public.record_coaching_slide_embedded_task_clear(uuid, text, uuid, text) from public;
grant execute on function public.record_coaching_slide_embedded_task_clear(uuid, text, uuid, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6. Onboarding provisioning (contract date = Block 1 Day 1 + welcome messages)
-- ---------------------------------------------------------------------------

create or replace function public.coaching_insert_welcome_messages(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nickname text;
  v_country text;
  v_pref_locale text;
  v_is_english boolean := false;
  v_coach_sender_id uuid;
  v_base_ts timestamptz := pg_catalog.now();
  v_msg1 text;
  v_msg2 text;
  v_msg3 text;
  v_msg4 text;
begin
  select
    nullif(btrim(p.nickname), ''),
    upper(coalesce(nullif(btrim(p.country), ''), '')),
    lower(coalesce(nullif(btrim(p.preferred_locale), ''), ''))
  into v_nickname, v_country, v_pref_locale
  from public.profiles p
  where p.id = p_user_id;

  if v_pref_locale = 'en' then
    v_is_english := true;
  elsif v_pref_locale = 'ja' then
    v_is_english := false;
  elsif v_country <> '' and v_country <> 'JP' then
    v_is_english := true;
  else
    v_is_english := false;
  end if;

  -- Prefer Toshio Nagayoshi admin account, then any admin, then fallback to user_id
  select u.id into v_coach_sender_id
  from auth.users u
  where lower(u.email) = 'toshiotawa@me.com'
  limit 1;

  if v_coach_sender_id is null then
    select p.id into v_coach_sender_id
    from public.profiles p
    where p.is_admin is true
    order by p.created_at asc nulls last
    limit 1;
  end if;

  if v_coach_sender_id is null then
    v_coach_sender_id := p_user_id;
  end if;

  if v_is_english then
    v_nickname := coalesce(v_nickname, 'there');
    v_msg1 := format(
      E'Hi %s!\nWelcome to Jazzify Personal Coaching.\n\nLet''s build your jazz playing together, step by step.\nFirst, please open Day 1 in the "Practice plan" tab and complete the "Initial Questionnaire" so we can get to know your instrument, experience, and goals.\n\nFrom there, we''ll shape your first 14-day block as well as your longer-term roadmap!',
      v_nickname
    );
    v_msg2 := E'Messages are replied to once a day by AI.\nBased on your messages, daily notes, and lesson progress, we adjust your curriculum and upcoming assignments.';
    v_msg3 := E'Your next day''s practice plan unlocks at 0:00 in your local timezone.\nCompleting each day in order unlocks the next one—future dates cannot be played ahead of time.';
    v_msg4 := E'If you miss a day, no worries—you can always catch up and complete past days together later (future dates remain locked until their date arrives).\nYou can also let us know schedule preferences—for example, if you can only play out loud on certain days, we can place playing assignments on those days.\n\nWe look forward to your questionnaire response!';
  else
    v_nickname := coalesce(v_nickname, 'あなた');
    v_msg1 := format(
      E'%sさん、こんにちは！\n永吉俊雄です。\n\nこれから一緒にジャズの練習を頑張っていきましょう。\nまずは「練習プラン」タブの1日目、「初回アンケート」を書いて、%sさんのことを教えてください。\n\n最初のブロックの14日間分のプランや、もっと大きなスパンでの目標を考えていきましょう！',
      v_nickname,
      v_nickname
    );
    v_msg2 := E'メッセージの返信は基本的にはAIが1日1回行います。\nカリキュラムの調整や手動での返信が必要な場合は私が行います。\n手動での対応は2週間に1度ほど、ブロックが変わるたびに行われます。';
    v_msg3 := E'練習プランは、お使いのタイムゾーンの0:00に次の日の分が開放されます。\n順番にクリアしていくことで次の日が開放され、未来の日付の課題を先にプレイすることはできません。';
    v_msg4 := E'練習ができなかった日があっても、後からまとめてプレイできます（未来の日付の課題はプレイできません）。\n「音が出せるのがこの曜日だけなので、その日に演奏課題を作ってほしい」といったご要望にもお応えできます。\n\nまずは初回アンケートのご回答をお待ちしています！';
  end if;

  insert into public.coaching_messages (user_id, sender_id, sender_role, body, created_at)
  values
    (p_user_id, v_coach_sender_id, 'coach', v_msg1, v_base_ts),
    (p_user_id, v_coach_sender_id, 'coach', v_msg2, v_base_ts + interval '1 second'),
    (p_user_id, v_coach_sender_id, 'coach', v_msg3, v_base_ts + interval '2 seconds'),
    (p_user_id, v_coach_sender_id, 'coach', v_msg4, v_base_ts + interval '3 seconds');
end;
$$;

revoke all on function public.coaching_insert_welcome_messages(uuid) from public;
grant execute on function public.coaching_insert_welcome_messages(uuid) to service_role;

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

  -- Idempotency guard per trigger_key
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

revoke all on function public.provision_coaching_onboarding(uuid, text, boolean) from public;
grant execute on function public.provision_coaching_onboarding(uuid, text, boolean) to service_role;

create or replace function public.coaching_subscription_after_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_new_active boolean;
  v_old_active boolean := false;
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
    v_old_active := old.entitlement_state in (
      'active',
      'payment_issue_with_access',
      'cancelled_but_active_until_end'
    );
    if v_old_active then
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

drop trigger if exists coaching_subscriptions_onboarding_trigger on public.coaching_subscriptions;
create trigger coaching_subscriptions_onboarding_trigger
  after insert or update of entitlement_state on public.coaching_subscriptions
  for each row execute function public.coaching_subscription_after_change();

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

revoke all on function public.ensure_coaching_onboarding() from public;
grant execute on function public.ensure_coaching_onboarding() to authenticated, service_role;
