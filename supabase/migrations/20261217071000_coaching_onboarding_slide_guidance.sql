-- Expand the first welcome message and questionnaire without resending or rewriting answers.
begin;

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
    v_msg2 := E'Messages are replied to once a day by AI.\nBased on your messages, daily notes, and lesson progress, we adjust your curriculum and upcoming assignments.';
    v_msg3 := E'Your next day''s practice plan unlocks at 0:00 in your local timezone.\nCompleting each day in order unlocks the next one—future dates cannot be played ahead of time.';
    v_msg4 := E'If you miss a day, no worries—you can always catch up and complete past days together later (future dates remain locked until their date arrives).\nYou can also let us know schedule preferences—for example, if you can only play out loud on certain days, we can place playing assignments on those days.\n\nWe look forward to your questionnaire response!';
  else
    v_nickname := coalesce(v_nickname, 'あなた');
    v_msg1 := format(
      E'%sさん、こんにちは！\n永吉俊雄です。\n\nこれから一緒にジャズの練習を頑張っていきましょう。\nまずは「練習プラン」タブの1日目、「初回アンケート」を書いて、%sさんのことを教えてください。\n\n最初のブロックの14日間分のプランや、もっと大きなスパンでの目標を考えていきましょう！\n\n「スライド」タブでは、受講者向けに公開されている各コースのレッスン1〜5を、前のレッスンをクリアしていなくても開けます。気になるコースがあれば、初回アンケートにコース名を書いてください。練習プランを考えるときの参考にします。',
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

with additions as (
  select item->>'after_id' as after_id, item->'question' as question, position
  from jsonb_array_elements($questions$
[
  {
    "after_id": "experience",
    "question": {
      "id": "experience_details",
      "type": "textarea",
      "required": false,
      "prompt": "これまでの演奏経験をもう少し教えてください。",
      "prompt_en": "Tell us a little more about your playing experience.",
      "placeholder": "例：ピアノ歴3年、ブルースを数曲。アドリブや伴奏はこれから。",
      "placeholder_en": "Example: Three years of piano, a few blues tunes, new to improvising and comping."
    }
  },
  {
    "after_id": "daily_practice_time",
    "question": {
      "id": "practice_pace",
      "type": "single_choice",
      "required": false,
      "prompt": "どんなペースなら無理なく続けられそうですか？",
      "prompt_en": "What pace feels sustainable for you?",
      "options": [
        {
          "id": "relaxed",
          "label": "ゆっくり。一つずつ定着させたい",
          "label_en": "A relaxed pace, one thing at a time"
        },
        {
          "id": "steady",
          "label": "着実に。復習しながら新しい課題も進めたい",
          "label_en": "A steady pace, with review and new material"
        },
        {
          "id": "faster",
          "label": "テンポよく。慣れた内容は先に進みたい",
          "label_en": "A faster pace, moving on when I’m comfortable"
        },
        {
          "id": "not_sure",
          "label": "まだわからない・おまかせ",
          "label_en": "Not sure yet; I’d like guidance"
        }
      ]
    }
  },
  {
    "after_id": "sound_environment",
    "question": {
      "id": "play_aloud_frequency",
      "type": "single_choice",
      "required": false,
      "prompt": "楽器の音を出して練習できる日は、週に何日くらいですか？",
      "prompt_en": "On how many days a week can you practice out loud?",
      "options": [
        {
          "id": "zero",
          "label": "ほとんどない（週0日）",
          "label_en": "Rarely or never (0 days)"
        },
        {
          "id": "one_two",
          "label": "週1〜2日",
          "label_en": "1–2 days"
        },
        {
          "id": "three_four",
          "label": "週3〜4日",
          "label_en": "3–4 days"
        },
        {
          "id": "five_seven",
          "label": "週5〜7日",
          "label_en": "5–7 days"
        },
        {
          "id": "varies",
          "label": "週によって変わる",
          "label_en": "It varies by week"
        }
      ]
    }
  },
  {
    "after_id": "short_term_goal",
    "question": {
      "id": "interested_slide_courses",
      "type": "textarea",
      "required": false,
      "prompt": "気になるスライドコースがあれば、コース名を教えてください。",
      "prompt_en": "Which slide courses, if any, would you like to explore?",
      "placeholder": "複数書いても、まだ決まっていなければ空欄でも大丈夫です。",
      "placeholder_en": "You can list more than one, or leave this blank if you’re not sure."
    }
  },
  {
    "after_id": null,
    "question": {
      "id": "additional_notes",
      "type": "textarea",
      "required": false,
      "prompt": "備考（伝えておきたいこと）",
      "prompt_en": "Additional notes",
      "placeholder": "レッスンや練習プランについて、ほかに伝えておきたいことがあれば自由に書いてください。",
      "placeholder_en": "Anything else you’d like us to know about your lessons or practice plan?"
    }
  }
]
$questions$::jsonb) with ordinality as x(item, position)
),
target as (
  select s.id, s.questionnaire_questions
  from public.coaching_slides s
  join public.coaching_slide_courses c on c.id = s.course_id
  where c.slug = 'onboarding-questionnaire'
    and s.order_index = 1
    and jsonb_typeof(s.questionnaire_questions) = 'array'
    and jsonb_array_length(s.questionnaire_questions) > 0
),
updated as (
  select t.id, (
    select jsonb_agg(ordered.question order by ordered.sort_group, ordered.offset_position)
    from (
      select original.question, original.position as sort_group, 0::bigint as offset_position
      from jsonb_array_elements(t.questionnaire_questions)
        with ordinality as original(question, position)
      union all
      select a.question,
        coalesce((
          select prior.position
          from jsonb_array_elements(t.questionnaire_questions)
            with ordinality as prior(question, position)
          where prior.question->>'id' = a.after_id
          order by prior.position
          limit 1
        ), jsonb_array_length(t.questionnaire_questions)::bigint + 1),
        a.position
      from additions a
      where not exists (
        select 1 from jsonb_array_elements(t.questionnaire_questions) as existing(question)
        where existing.question->>'id' = a.question->>'id'
      )
    ) ordered
  ) as questionnaire_questions
  from target t
)
update public.coaching_slides s
set questionnaire_questions = u.questionnaire_questions,
    updated_at = pg_catalog.now()
from updated u
where s.id = u.id
  and s.questionnaire_questions is distinct from u.questionnaire_questions;

commit;
