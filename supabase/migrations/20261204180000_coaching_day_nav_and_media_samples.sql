-- Test account: yesterday (cleared), today, and tomorrow (locked by date).
-- One slide gains image, audio, and link samples. One coaching message carries a URL.

do $seed$
declare
  v_user uuid;
  v_cycle uuid;
  v_today date;
  v_today_day uuid;
  v_yesterday uuid;
  v_tomorrow uuid;
  v_slide uuid;
begin
  select u.id
    into v_user
  from auth.users u
  where lower(u.email) = 'toshiotawa@me.com'
  limit 1;

  if v_user is null then
    raise notice 'toshiotawa@me.com was not found; skipped day samples';
    return;
  end if;

  select c.id
    into v_cycle
  from public.coaching_cycles c
  where c.user_id = v_user
    and c.title = 'テスト用コーチング'
  order by c.cycle_number desc
  limit 1;

  if v_cycle is null then
    raise notice 'test coaching cycle was not found; skipped day samples';
    return;
  end if;

  select d.scheduled_date, d.id
    into v_today, v_today_day
  from public.coaching_days d
  where d.cycle_id = v_cycle
    and d.day_number = 1;

  if v_today_day is not null and not exists (
    select 1 from public.coaching_days d
    where d.cycle_id = v_cycle and d.day_number = 2
  ) then
    update public.coaching_days
    set day_number = 2, updated_at = pg_catalog.now()
    where id = v_today_day;
  end if;

  select d.scheduled_date, d.id
    into v_today, v_today_day
  from public.coaching_days d
  where d.cycle_id = v_cycle
    and d.day_number = 2;

  if v_today is null then
    v_today := (pg_catalog.now() at time zone 'Asia/Tokyo')::date;
  end if;

  if not exists (
    select 1 from public.coaching_days d
    where d.cycle_id = v_cycle and d.day_number = 1
  ) then
    insert into public.coaching_days (
      cycle_id, user_id, day_number, scheduled_date, title, title_en,
      coach_message, coach_message_en, is_completed, completed_at, clear_source
    ) values (
      v_cycle,
      v_user,
      1,
      v_today - 1,
      'テスト 前日',
      'Test previous day',
      '前日の復習です。クリア済みなので、今日から戻れます。',
      'A cleared previous day you can reopen.',
      true,
      pg_catalog.now(),
      'force'
    )
    returning id into v_yesterday;

    insert into public.coaching_day_tasks (
      day_id, user_id, order_index, task_type, title, title_en,
      description, description_en, is_required, is_completed, completed_at, clear_source
    ) values (
      v_yesterday,
      v_user,
      1,
      'text_report',
      '前日のメモ',
      'Yesterday''s note',
      'すでに完了した課題です。',
      'This task is already complete.',
      true,
      true,
      pg_catalog.now(),
      'force'
    );
  end if;

  if not exists (
    select 1 from public.coaching_days d
    where d.cycle_id = v_cycle and d.day_number = 3
  ) then
    insert into public.coaching_days (
      cycle_id, user_id, day_number, scheduled_date, title, title_en,
      coach_message, coach_message_en
    ) values (
      v_cycle,
      v_user,
      3,
      v_today + 1,
      'テスト 翌日',
      'Test next day',
      '日付が来るまで、この日は開けません。',
      'This day stays closed until its date.'
    )
    returning id into v_tomorrow;

    select s.id
      into v_slide
    from public.coaching_slides s
    join public.coaching_slide_courses c on c.id = s.course_id
    where c.slug = 'test-ii-v-i' and s.order_index = 1;

    if v_slide is not null then
      insert into public.coaching_day_tasks (
        day_id, user_id, order_index, task_type, title, title_en,
        description, description_en, slide_id, is_required
      ) values (
        v_tomorrow,
        v_user,
        1,
        'slide',
        '翌日のスライド',
        'Tomorrow''s slide',
        '今日をクリアしても、日付が明日になるまで開けません。',
        'Stays closed until tomorrow, even after today is cleared.',
        v_slide,
        true
      );
    end if;
  end if;

  update public.coaching_slides s
  set
    blocks = jsonb_build_array(
      jsonb_build_object(
        'type', 'text',
        'text', E'表示テストです。公式サイトは https://jazzify.jp/ です。'
      ),
      jsonb_build_object(
        'type', 'link',
        'url', 'https://jazzify.jp/',
        'caption', 'Jazzify を開く'
      ),
      jsonb_build_object(
        'type', 'image',
        'url', 'https://jazzify.jp/newLP/hero-poster.webp',
        'caption', '画像テスト'
      ),
      jsonb_build_object(
        'type', 'audio',
        'url', 'https://jazzify-cdn.com/fantasy-bgm/ear-training-self-paced-drum-loop.mp3'
      )
    ),
    updated_at = pg_catalog.now()
  from public.coaching_slide_courses c
  where s.course_id = c.id
    and c.slug = 'test-guide-tones'
    and s.order_index = 5
    and not (s.blocks @> jsonb_build_array(jsonb_build_object('type', 'image')));

  if not exists (
    select 1
    from public.coaching_messages m
    where m.user_id = v_user
      and m.body like '%https://jazzify.jp/%'
      and m.deleted_at is null
  ) then
    insert into public.coaching_messages (
      user_id, sender_id, sender_role, body
    ) values (
      v_user,
      v_user,
      'coach',
      'メッセージのリンクテストです。https://jazzify.jp/ を開いてください。'
    );
  end if;
end;
$seed$;
