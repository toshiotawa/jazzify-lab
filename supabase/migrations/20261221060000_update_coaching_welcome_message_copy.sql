-- Update coaching welcome message 2 (JP/EN): remove "AI replies" wording.
-- JP: replies roughly once a day; Toshio Nagayoshi adjusts the curriculum / replies individually at each ~2-week block transition.
-- EN: passive, service-oriented wording (no AI, no human/instructor mention).
-- Based on the production definition of public.coaching_insert_welcome_messages(uuid); only v_msg2 changes.
-- Privileges are intentionally untouched: CREATE OR REPLACE keeps the existing ACL
-- (production: postgres, anon, authenticated, service_role).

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
