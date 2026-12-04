-- Coaching slide catalog audience (one settings row) plus two test courses.
-- slide_courses_audience = admins_only: only admins can see or grade slide courses.
-- Flip that row to subscribers when coaching members should see them too.

create table if not exists public.coaching_settings (
  key text primary key,
  audience text not null check (audience in ('admins_only', 'subscribers')),
  updated_at timestamptz not null default now()
);

alter table public.coaching_settings enable row level security;

drop policy if exists coaching_settings_read on public.coaching_settings;
create policy coaching_settings_read on public.coaching_settings
  for select to authenticated
  using (true);

drop policy if exists coaching_settings_admin_write on public.coaching_settings;
create policy coaching_settings_admin_write on public.coaching_settings
  for all to authenticated
  using (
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

grant select on public.coaching_settings to authenticated;
grant insert, update, delete on public.coaching_settings to authenticated;

insert into public.coaching_settings (key, audience)
values ('slide_courses_audience', 'admins_only')
on conflict (key) do nothing;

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
            from public.coaching_settings s
            where s.key = 'slide_courses_audience'
              and s.audience = 'subscribers'
          )
        )
      )
  );
$$;

revoke all on function public.coaching_slide_catalog_visible_to_caller() from public, anon, authenticated;
grant execute on function public.coaching_slide_catalog_visible_to_caller() to authenticated, service_role;

drop policy if exists coaching_slide_courses_read on public.coaching_slide_courses;
create policy coaching_slide_courses_read on public.coaching_slide_courses
  for select to authenticated using (
    public.coaching_slide_catalog_visible_to_caller()
    and (
      is_published is true
      or exists (
        select 1 from public.profiles p
        where p.id = (select auth.uid()) and p.is_admin is true
      )
    )
  );

drop policy if exists coaching_slides_list_read on public.coaching_slides;
create policy coaching_slides_list_read on public.coaching_slides
  for select to authenticated using (
    public.coaching_slide_catalog_visible_to_caller()
    and (
      is_published is true
      or exists (
        select 1 from public.profiles p
        where p.id = (select auth.uid()) and p.is_admin is true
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
  if v_caller is null or not public.coaching_slide_catalog_visible_to_caller() then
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
  if v_caller is null or not public.coaching_slide_catalog_visible_to_caller() then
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
-- Test courses: 5 slides each
-- ---------------------------------------------------------------------------

insert into public.coaching_slide_courses (
  slug, title, title_en, description, description_en, order_index, is_published
) values
  (
    'test-guide-tones',
    'ガイドトーン入門',
    'Guide Tones',
    '3度と7度でコードの色を確認するテスト用コースです。',
    'Test course for hearing 3rds and 7ths.',
    1,
    true
  ),
  (
    'test-ii-v-i',
    'II-V-I の基本',
    'II–V–I Basics',
    'キーCの II-V-I を確認するテスト用コースです。',
    'Test course for a C major II–V–I.',
    2,
    true
  )
on conflict (slug) do nothing;

insert into public.coaching_slides (
  course_id, order_index, title, title_en, blocks, quiz_questions, is_published
)
select c.id, s.order_index, s.title, s.title_en, s.blocks, s.quiz_questions, true
from public.coaching_slide_courses c
join (
  values
    (
      'test-guide-tones'::text,
      1::integer,
      'ガイドトーンとは'::text,
      'What guide tones are'::text,
      jsonb_build_array(jsonb_build_object(
        'type', 'text',
        'text', 'ガイドトーンはコードの3度と7度です。ルートや5度より、コードの明るさと機能がわかります。'
      )),
      jsonb_build_array(jsonb_build_object(
        'id', 'q1',
        'prompt', 'ガイドトーンにあたる音はどれ？',
        'correct_option_id', 'b',
        'options', jsonb_build_array(
          jsonb_build_object('id', 'a', 'label', 'ルートと5度'),
          jsonb_build_object('id', 'b', 'label', '3度と7度'),
          jsonb_build_object('id', 'c', 'label', '9度と13度')
        )
      ))
    ),
    (
      'test-guide-tones',
      2,
      'メジャーセブンス',
      'Major sevenths',
      jsonb_build_array(jsonb_build_object(
        'type', 'text',
        'text', 'Cmaj7 のガイドトーンはミ（E）とシ（B）です。長3度と長7度だとメジャーセブンスの響きになります。'
      )),
      jsonb_build_array(jsonb_build_object(
        'id', 'q1',
        'prompt', 'Cmaj7 のガイドトーンは？',
        'correct_option_id', 'a',
        'options', jsonb_build_array(
          jsonb_build_object('id', 'a', 'label', 'ミとシ'),
          jsonb_build_object('id', 'b', 'label', 'ミとシ♭'),
          jsonb_build_object('id', 'c', 'label', 'レとラ')
        )
      ))
    ),
    (
      'test-guide-tones',
      3,
      'ドミナントセブンス',
      'Dominant sevenths',
      jsonb_build_array(jsonb_build_object(
        'type', 'text',
        'text', 'G7 のガイドトーンはシ（B）とファ（F）です。長3度と短7度の組み合わせがドミナントの緊張を作ります。'
      )),
      jsonb_build_array(jsonb_build_object(
        'id', 'q1',
        'prompt', 'G7 のガイドトーンは？',
        'correct_option_id', 'a',
        'options', jsonb_build_array(
          jsonb_build_object('id', 'a', 'label', 'シとファ'),
          jsonb_build_object('id', 'b', 'label', 'シとファ♯'),
          jsonb_build_object('id', 'c', 'label', 'レとソ')
        )
      ))
    ),
    (
      'test-guide-tones',
      4,
      'マイナーセブンス',
      'Minor sevenths',
      jsonb_build_array(jsonb_build_object(
        'type', 'text',
        'text', 'Dm7 のガイドトーンはファ（F）とド（C）です。短3度と短7度だとマイナーセブンスになります。'
      )),
      jsonb_build_array(jsonb_build_object(
        'id', 'q1',
        'prompt', 'Dm7 のガイドトーンは？',
        'correct_option_id', 'b',
        'options', jsonb_build_array(
          jsonb_build_object('id', 'a', 'label', 'ファ♯とド'),
          jsonb_build_object('id', 'b', 'label', 'ファとド'),
          jsonb_build_object('id', 'c', 'label', 'ファとシ')
        )
      ))
    ),
    (
      'test-guide-tones',
      5,
      '半音で解決する',
      'Resolving by half step',
      jsonb_build_array(jsonb_build_object(
        'type', 'text',
        'text', 'Dm7 のファは G7 でも共通音です。ドは半音下がってシになります。この半音の動きが II-V の骨格です。'
      )),
      jsonb_build_array(jsonb_build_object(
        'id', 'q1',
        'prompt', 'Dm7 から G7 へ進むとき、半音で動くガイドトーンは？',
        'correct_option_id', 'b',
        'options', jsonb_build_array(
          jsonb_build_object('id', 'a', 'label', 'ファ → ミ'),
          jsonb_build_object('id', 'b', 'label', 'ド → シ'),
          jsonb_build_object('id', 'c', 'label', 'レ → ド')
        )
      ))
    ),
    (
      'test-ii-v-i',
      1,
      'キーCのコード',
      'The chords in C',
      jsonb_build_array(jsonb_build_object(
        'type', 'text',
        'text', 'キーCの II-V-I は Dm7、G7、Cmaj7 です。ジャズでいちばんよく出る進行です。'
      )),
      jsonb_build_array(jsonb_build_object(
        'id', 'q1',
        'prompt', 'キーCの II-V-I はどれ？',
        'correct_option_id', 'a',
        'options', jsonb_build_array(
          jsonb_build_object('id', 'a', 'label', 'Dm7 → G7 → Cmaj7'),
          jsonb_build_object('id', 'b', 'label', 'Em7 → A7 → Dmaj7'),
          jsonb_build_object('id', 'c', 'label', 'Dm7 → G7 → Cm7')
        )
      ))
    ),
    (
      'test-ii-v-i',
      2,
      '7度の解決',
      'The 7th resolves',
      jsonb_build_array(jsonb_build_object(
        'type', 'text',
        'text', 'G7 の短7度ファは、Cmaj7 の長3度ミへ半音下行します。Vの7度が I の3度へ解決します。'
      )),
      jsonb_build_array(jsonb_build_object(
        'id', 'q1',
        'prompt', 'G7 のファは Cmaj7 のどの音へ解決する？',
        'correct_option_id', 'b',
        'options', jsonb_build_array(
          jsonb_build_object('id', 'a', 'label', 'ド'),
          jsonb_build_object('id', 'b', 'label', 'ミ'),
          jsonb_build_object('id', 'c', 'label', 'ソ')
        )
      ))
    ),
    (
      'test-ii-v-i',
      3,
      '3度の保留',
      'The 3rd can hold',
      jsonb_build_array(jsonb_build_object(
        'type', 'text',
        'text', 'G7 の長3度シは、Cmaj7 の長7度シとして同じ音のまま残せます。必ずルートへ下ろす必要はありません。'
      )),
      jsonb_build_array(jsonb_build_object(
        'id', 'q1',
        'prompt', 'G7 のシは Cmaj7 でどう扱える？',
        'correct_option_id', 'b',
        'options', jsonb_build_array(
          jsonb_build_object('id', 'a', 'label', '必ずドへ解決する'),
          jsonb_build_object('id', 'b', 'label', '長7度として同じ音で残せる'),
          jsonb_build_object('id', 'c', 'label', 'ミへ上げる')
        )
      ))
    ),
    (
      'test-ii-v-i',
      4,
      'スケールの対応',
      'Matching scales',
      jsonb_build_array(jsonb_build_object(
        'type', 'text',
        'text', 'Dm7 には Dドリアン、G7 には Gミクソリディアン、Cmaj7 には Cアイオニアン（メジャースケール）が基本です。'
      )),
      jsonb_build_array(jsonb_build_object(
        'id', 'q1',
        'prompt', 'G7 の基本スケールは？',
        'correct_option_id', 'a',
        'options', jsonb_build_array(
          jsonb_build_object('id', 'a', 'label', 'Gミクソリディアン'),
          jsonb_build_object('id', 'b', 'label', 'Gドリアン'),
          jsonb_build_object('id', 'c', 'label', 'Gロクリアン')
        )
      ))
    ),
    (
      'test-ii-v-i',
      5,
      '今日の練習',
      'Today''s practice',
      jsonb_build_array(jsonb_build_object(
        'type', 'text',
        'text', '左手でガイドトーン、右手でコードトーンを1音ずつ弾きます。Dm7–G7–Cmaj7 を2小節ずつ、遅いテンポで繰り返します。'
      )),
      jsonb_build_array(jsonb_build_object(
        'id', 'q1',
        'prompt', 'このスライドの練習で左手が弾くのは？',
        'correct_option_id', 'a',
        'options', jsonb_build_array(
          jsonb_build_object('id', 'a', 'label', 'ガイドトーン'),
          jsonb_build_object('id', 'b', 'label', 'スケールを全部'),
          jsonb_build_object('id', 'c', 'label', 'ウォーキングベースだけ')
        )
      ))
    )
) as s(slug, order_index, title, title_en, blocks, quiz_questions)
  on s.slug = c.slug
where not exists (
  select 1
  from public.coaching_slides existing
  where existing.course_id = c.id
    and existing.order_index = s.order_index
);

-- ---------------------------------------------------------------------------
-- Today's test plan for the admin test account
-- ---------------------------------------------------------------------------

do $seed$
declare
  v_user uuid;
  v_tz text;
  v_today date;
  v_cycle uuid;
  v_day uuid;
  v_cycle_number integer;
  v_slide_guide uuid;
  v_slide_iiv uuid;
begin
  select u.id
    into v_user
  from auth.users u
  where lower(u.email) = 'toshiotawa@me.com'
  limit 1;

  if v_user is null then
    raise notice 'toshiotawa@me.com was not found; skipped today coaching task';
    return;
  end if;

  select coalesce(
    nullif(btrim(p.timezone), ''),
    case upper(coalesce(p.country, ''))
      when 'JP' then 'Asia/Tokyo'
      when 'US' then 'America/New_York'
      when 'GB' then 'Europe/London'
      when 'AU' then 'Australia/Sydney'
      when 'KR' then 'Asia/Seoul'
      when 'TW' then 'Asia/Taipei'
      when 'DE' then 'Europe/Berlin'
      when 'FR' then 'Europe/Paris'
      else 'Asia/Tokyo'
    end
  )
    into v_tz
  from public.profiles p
  where p.id = v_user;

  v_tz := coalesce(nullif(v_tz, ''), 'Asia/Tokyo');

  begin
    v_today := (pg_catalog.now() at time zone v_tz)::date;
  exception
    when others then
      v_today := (pg_catalog.now() at time zone 'Asia/Tokyo')::date;
  end;

  select c.id
    into v_cycle
  from public.coaching_cycles c
  where c.user_id = v_user
    and c.title = 'テスト用コーチング'
  order by c.cycle_number desc
  limit 1;

  if v_cycle is null then
    select coalesce(max(c.cycle_number), 0) + 1
      into v_cycle_number
    from public.coaching_cycles c
    where c.user_id = v_user;

    insert into public.coaching_cycles (
      user_id, cycle_number, title, title_en, goal_summary, goal_summary_en,
      start_date, end_date, status
    ) values (
      v_user,
      v_cycle_number,
      'テスト用コーチング',
      'Test coaching',
      'テスト用スライド2コースと、今日の課題の表示を確認します。',
      'Check the two test slide courses and today''s task.',
      v_today,
      v_today + 13,
      'active'
    )
    returning id into v_cycle;
  else
    update public.coaching_cycles
    set
      start_date = v_today,
      end_date = v_today + 13,
      status = 'active',
      updated_at = pg_catalog.now()
    where id = v_cycle;
  end if;

  update public.coaching_cycles
  set status = 'completed', updated_at = pg_catalog.now()
  where user_id = v_user
    and status = 'active'
    and id <> v_cycle;

  select d.id
    into v_day
  from public.coaching_days d
  where d.cycle_id = v_cycle
    and d.day_number = 1;

  if v_day is null then
    insert into public.coaching_days (
      cycle_id, user_id, day_number, scheduled_date, title, title_en,
      coach_message, coach_message_en
    ) values (
      v_cycle,
      v_user,
      1,
      v_today,
      'テスト 1日目',
      'Test day 1',
      '今日はテスト用スライドを1枚ずつ開いて、クイズを解いてください。',
      'Open one slide from each test course and answer the quiz.'
    )
    returning id into v_day;
  else
    update public.coaching_days
    set scheduled_date = v_today, updated_at = pg_catalog.now()
    where id = v_day;
  end if;

  select s.id
    into v_slide_guide
  from public.coaching_slides s
  join public.coaching_slide_courses c on c.id = s.course_id
  where c.slug = 'test-guide-tones' and s.order_index = 1;

  select s.id
    into v_slide_iiv
  from public.coaching_slides s
  join public.coaching_slide_courses c on c.id = s.course_id
  where c.slug = 'test-ii-v-i' and s.order_index = 1;

  if v_slide_guide is not null and not exists (
    select 1 from public.coaching_day_tasks t
    where t.day_id = v_day and t.slide_id = v_slide_guide
  ) then
    insert into public.coaching_day_tasks (
      day_id, user_id, order_index, task_type, title, title_en,
      description, description_en, slide_id, is_required
    ) values (
      v_day, v_user, 1, 'slide',
      'ガイドトーン入門の1枚目',
      'Guide tones, slide 1',
      'スライドを開いて確認クイズに答えてください。',
      'Open the slide and answer the quiz.',
      v_slide_guide,
      true
    );
  end if;

  if v_slide_iiv is not null and not exists (
    select 1 from public.coaching_day_tasks t
    where t.day_id = v_day and t.slide_id = v_slide_iiv
  ) then
    insert into public.coaching_day_tasks (
      day_id, user_id, order_index, task_type, title, title_en,
      description, description_en, slide_id, is_required
    ) values (
      v_day, v_user, 2, 'slide',
      'II-V-I の基本の1枚目',
      'II–V–I basics, slide 1',
      'スライドを開いて確認クイズに答えてください。',
      'Open the slide and answer the quiz.',
      v_slide_iiv,
      true
    );
  end if;

  if not exists (
    select 1 from public.coaching_day_tasks t
    where t.day_id = v_day and t.task_type = 'text_report' and t.title = '今日の練習メモ'
  ) then
    insert into public.coaching_day_tasks (
      day_id, user_id, order_index, task_type, title, title_en,
      description, description_en, is_required
    ) values (
      v_day, v_user, 3, 'text_report',
      '今日の練習メモ',
      'Today''s practice note',
      '気づいたことを一言残して完了報告してください。空欄でも送れます。',
      'Leave a short note, or send the report blank.',
      true
    );
  end if;

  insert into public.coaching_user_slide_unlocks (user_id, course_id, max_unlocked_order)
  select v_user, c.id, 5
  from public.coaching_slide_courses c
  where c.slug in ('test-guide-tones', 'test-ii-v-i')
  on conflict (user_id, course_id) do update
  set
    max_unlocked_order = greatest(public.coaching_user_slide_unlocks.max_unlocked_order, excluded.max_unlocked_order),
    updated_at = pg_catalog.now();
end;
$seed$;
