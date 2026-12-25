-- Multilingual locale foundation for 8 LTR locales:
--   ja, en, de, fr, ko, zh-Hant, it, es
--
-- 1. Expand CHECK constraints on profiles.preferred_locale, dashboard_notices.locale,
--    and coaching_dashboard_banners.locale.
-- 2. Fix derive_billing_currency_from_locale so any non-Japanese locale derives USD
--    (previously only 'en' derived USD and new locales like 'de' would wrongly derive JPY).
-- 3. Fix coaching_insert_welcome_messages and coaching_insert_resume_message so any
--    non-Japanese locale receives the English fallback instead of Japanese.
-- 4. Add nullable-free i18n jsonb column (DEFAULT '{}'::jsonb) to content tables so
--    translations for de/fr/ko/zh-Hant/it/es can be added without column sprawl or joins.
--    No GIN index is added because i18n is display-only (not queried via WHERE/filter).

-- ---------------------------------------------------------------------------
-- 1. Locale CHECK constraints
-- ---------------------------------------------------------------------------

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_preferred_locale_chk;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_preferred_locale_chk
  CHECK (
    preferred_locale IS NULL
    OR preferred_locale IN ('ja', 'en', 'de', 'fr', 'ko', 'zh-Hant', 'it', 'es')
  );

DO $$
DECLARE
  v_table text;
  v_constraint record;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['dashboard_notices', 'coaching_dashboard_banners']
  LOOP
    IF to_regclass(format('public.%I', v_table)) IS NULL THEN
      CONTINUE;
    END IF;

    FOR v_constraint IN
      SELECT c.conname
      FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.conrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
      WHERE n.nspname = 'public'
        AND t.relname = v_table
        AND c.contype = 'c'
        AND pg_get_constraintdef(c.oid) ILIKE '%locale%'
    LOOP
      EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', v_table, v_constraint.conname);
    END LOOP;

    EXECUTE format(
      'ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (locale IN (''ja'', ''en'', ''de'', ''fr'', ''ko'', ''zh-Hant'', ''it'', ''es''))',
      v_table,
      v_table || '_locale_chk'
    );
  END LOOP;
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. Billing currency derivation (any non-Japanese locale -> USD)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.derive_billing_currency_from_locale(locale text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN locale IS NULL OR lower(btrim(locale)) = '' OR lower(btrim(locale)) = 'ja' THEN 'JPY'
    ELSE 'USD'
  END;
$$;

-- ---------------------------------------------------------------------------
-- 3. Coaching automated message RPCs (non-Japanese locales -> EN fallback)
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

  if v_pref_locale = 'ja' then
    v_is_english := false;
  elsif v_pref_locale <> '' then
    v_is_english := true;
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
      E'Hi %s!\nWelcome to Jazzify Personal Coaching.\n\nLet''s build your jazz playing together, step by step.\nFirst, please open Day 1 in the "Practice plan" tab and complete the "Initial Questionnaire" so we can get to know your instrument, experience, and goals.\n\nFrom there, we''ll shape your first 14-day block as well as your longer-term roadmap!\n\nIn the "Slides" tab, you can open published Lessons 1–5 in any course available to coaching members, without completing earlier lessons. If a course catches your eye, tell us its name in the Initial Questionnaire so we can take it into account when planning your practice.',
      v_nickname
    );
    v_msg2 := E'Messages are answered once a day.\nBased on your messages, daily notes, and lesson progress, your curriculum and upcoming assignments are updated.';
    v_msg3 := E'Your next day''s practice plan unlocks at 0:00 in your local timezone.\nCompleting each day in order unlocks the next one—future dates cannot be played ahead of time.';
    v_msg4 := E'If you miss a day, no worries—you can always catch up and complete past days together later (future dates remain locked until their date arrives).\nYou can also let us know schedule preferences—for example, if you can only play out loud on certain days, we can place playing assignments on those days.\n\nWe look forward to your questionnaire response!';
  else
    v_nickname := coalesce(v_nickname, 'あなた');
    v_msg1 := format(
      E'%sさん、こんにちは！\n永吉俊雄です。\n\nこれから一緒にジャズの練習を頑張っていきましょう。\nまずは「練習プラン」タブの1日目、「初回アンケート」を書いて、%sさんのことを教えてください。\n\n最初のブロックの14日間分のプランや、もっと大きなスパンでの目標を考えていきましょう！\n\n「スライド」タブでは、受講者向けに公開されている各コースのレッスン1〜5を、前のレッスンをクリアしていなくても開けます。気になるコースがあれば、初回アンケートにコース名を書いてください。練習プランを考えるときの参考にします。',
      v_nickname,
      v_nickname
    );
    v_msg2 := E'メッセージの返信は1日1回をめどに行います。\n約2週間に1度、ブロックが変わるタイミングで私（永吉俊雄）がカリキュラムの調整や個別の返信も行います。';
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

create or replace function public.coaching_insert_resume_message(p_user_id uuid)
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
  v_msg text;
begin
  select
    nullif(btrim(p.nickname), ''),
    upper(coalesce(nullif(btrim(p.country), ''), '')),
    lower(coalesce(nullif(btrim(p.preferred_locale), ''), ''))
  into v_nickname, v_country, v_pref_locale
  from public.profiles p
  where p.id = p_user_id;

  if v_pref_locale = 'ja' then
    v_is_english := false;
  elsif v_pref_locale <> '' then
    v_is_english := true;
  elsif v_country <> '' and v_country <> 'JP' then
    v_is_english := true;
  else
    v_is_english := false;
  end if;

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
    v_msg := format(
      E'Welcome back, %s!\nYour previous practice progress and unlocked slides have been restored, so you can pick up right where you left off.\n\nIf your current goals or weekly practice schedule have changed, feel free to let us know here anytime.',
      v_nickname
    );
  else
    v_nickname := coalesce(v_nickname, 'あなた');
    v_msg := format(
      E'%sさん、おかえりなさい！\nこれまでの練習進捗や解放済みスライドを引き継いで、前回の続きから練習を再開できます。\n\n現在の目標や練習ペースに変更があれば、いつでもメッセージで教えてください。',
      v_nickname
    );
  end if;

  insert into public.coaching_messages (user_id, sender_id, sender_role, body, created_at)
  values (p_user_id, v_coach_sender_id, 'coach', v_msg, pg_catalog.now());
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Hybrid i18n jsonb column on localized content tables
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'announcements',
    'app_release_versions',
    'badges',
    'balloon_rush_play_dialogues',
    'balloon_rush_stages',
    'billing_campaigns',
    'coaching_cycles',
    'coaching_day_tasks',
    'coaching_days',
    'coaching_slide_courses',
    'coaching_slides',
    'courses',
    'defense_stages',
    'ear_training_phrases',
    'ear_training_stages',
    'ear_training_tutorial_scripts',
    'fantasy_stages',
    'lesson_songs',
    'lessons',
    'play_map_blocks',
    'play_map_nodes',
    'survival_block_boss_intro_scripts',
    'survival_stage_blocks',
    'survival_stage_intro_scripts',
    'survival_stage_play_dialogues',
    'survival_stages',
    'survival_tutorial_scripts',
    'training_categories',
    'training_goal_sets',
    'training_ui_texts',
    'trainings',
    'video_lesson_stages'
  ]
  LOOP
    IF to_regclass(format('public.%I', v_table)) IS NOT NULL THEN
      EXECUTE format(
        'ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS i18n jsonb NOT NULL DEFAULT ''{}''::jsonb',
        v_table
      );
    END IF;
  END LOOP;
END;
$$;
