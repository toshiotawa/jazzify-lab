-- Remove the remaining "AI" wording from the Web Japanese unsubscribed coaching dashboard banner.
update public.coaching_dashboard_banners
set title = 'パーソナルコーチングで毎日の練習を',
    updated_at = now()
where id = 'ec0d5ccd-32c0-452f-8d4c-8cbd8c390f1e'
  and platform = 'web' and locale = 'ja' and audience_state = 'unsubscribed'
  and title = 'AIコーチングで毎日の練習を';

-- Rewrite the welcome message 2 previously delivered to the test account (test@jazzify.jp) on 2026-12-18
-- with the updated Japanese copy. Scoped to that single row and the test account only.
update public.coaching_messages m
set body = E'メッセージの返信は1日1回をめどに行います。\n約2週間に1度、ブロックが変わるタイミングで私（永吉俊雄）がカリキュラムの調整や個別の返信も行います。'
from auth.users u
where m.id = 'ff415bf9-c28a-4289-958d-6ba457b39283'
  and u.id = m.user_id
  and lower(u.email) = 'test@jazzify.jp'
  and m.body like 'メッセージの返信は基本的にはAIが1日1回行います。%';
