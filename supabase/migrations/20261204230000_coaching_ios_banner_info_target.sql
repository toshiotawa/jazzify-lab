-- iOS unsubscribed coaching banners: in-app info only (no external purchase URLs).

update public.coaching_dashboard_banners
set
  title = '個別コーチング',
  body = '毎日の練習プランとスライド教材、コーチとのメッセージの概要はアプリ内でご覧いただけます。',
  action_label = '詳細を見る',
  action_target = 'coaching-info'
where platform = 'ios'
  and locale = 'ja'
  and audience_state = 'unsubscribed';

update public.coaching_dashboard_banners
set
  title = 'Personal coaching',
  body = 'See how daily plans, slide lessons, and coach messaging work in the app.',
  action_label = 'Learn more',
  action_target = 'coaching-info'
where platform = 'ios'
  and locale = 'en'
  and audience_state = 'unsubscribed';