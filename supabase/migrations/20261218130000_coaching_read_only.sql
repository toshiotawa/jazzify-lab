-- Use the database clock for both clients and for protected operations.
-- Preserve rank-only access for legacy members without a billing mirror.
create or replace function public.fetch_own_coaching_entitlement()
returns text language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select case when s.entitlement_state = 'cancelled_but_active_until_end'
                      and s.current_period_ends_at <= now()
                then 'expired' else s.entitlement_state end
    from public.coaching_subscriptions s
    where s.user_id = (select auth.uid())
    order by (s.entitlement_state in ('active', 'payment_issue_with_access',
              'cancelled_but_active_until_end')) desc, s.created_at desc, s.id desc
    limit 1
  ), case when exists (
    select 1 from public.profiles p where p.id = (select auth.uid()) and p.rank::text = 'coaching'
  ) then 'active' else 'none' end);
$$;
revoke all on function public.fetch_own_coaching_entitlement() from public, anon, authenticated;
grant execute on function public.fetch_own_coaching_entitlement() to authenticated;

create or replace function public.caller_can_read_coaching()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p where p.id = (select auth.uid()) and (
      p.is_admin is true or public.fetch_own_coaching_entitlement() in (
        'active', 'payment_issue_with_access', 'cancelled_but_active_until_end'
      )
    )
  );
$$;

-- Inactive accounts get a projection instead of direct access to future tasks,
-- launch configurations and grading rules. Existing admin policies remain intact.
alter policy coaching_cycles_owner_read on public.coaching_cycles
  using (user_id = (select auth.uid()) and (select public.caller_can_read_coaching()));
alter policy coaching_days_owner_read on public.coaching_days
  using (user_id = (select auth.uid()) and (select public.caller_can_read_coaching()));
alter policy coaching_day_tasks_owner_read on public.coaching_day_tasks
  using (user_id = (select auth.uid()) and (select public.caller_can_read_coaching()));
alter policy coaching_messages_storage_delete on storage.objects
  using (bucket_id = 'coaching-messages' and (select public.caller_can_read_coaching()) and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
  ));

-- No user-id parameter. Both clients share the same localized examples.
-- Archive messages use the existing owner-scoped thread (including signed media).
create or replace function public.fetch_coaching_read_only(p_english boolean default false)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  uid_self uuid := auth.uid();
  archive boolean;
  cutoff timestamptz;
  last_day date;
  tz text;
  courses jsonb;
  days jsonb;
  examples jsonb := '[]';
begin
  if uid_self is null or public.fetch_coaching_slide_effective_audience() <> 'subscribers'
     or public.caller_can_read_coaching() then
    raise exception 'read-only coaching unavailable' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'title', coalesce(nullif(case when p_english then c.title_en end, ''), c.title),
    'lessons', (
      select coalesce(jsonb_agg(coalesce(nullif(case when p_english then s.title_en end, ''), s.title)
        order by s.order_index, s.id), '[]')
      from public.coaching_slides s where s.course_id = c.id and s.is_published
    )
  ) order by c.order_index, c.id), '[]') into courses
  from public.coaching_slide_courses c
  where c.is_published and c.slug not in ('onboarding-questionnaire', 'test-guide-tones', 'test-ii-v-i')
    and coalesce(c.audience, (select audience from public.coaching_settings
      where key = 'slide_courses_audience'), 'admins_only') = 'subscribers';

  select exists (select 1 from public.coaching_cycles where user_id = uid_self)
    or exists (select 1 from public.coaching_messages where user_id = uid_self and deleted_at is null)
    or exists (select 1 from public.coaching_subscriptions where user_id = uid_self
               and (entitlement_state = 'expired' or
                    (entitlement_state = 'cancelled_but_active_until_end' and current_period_ends_at <= now())))
    into archive;

  if archive then
    -- Stop the schedule at the end of access, even if the old cycle is still active.
    select least(now(), s.current_period_ends_at, s.pending_cancel_effective_at,
                 case when s.entitlement_state <> 'cancelled_but_active_until_end' then s.updated_at end)
      into cutoff from public.coaching_subscriptions s where s.user_id = uid_self
      order by s.created_at desc, s.id desc limit 1;
    select coalesce((select name from pg_catalog.pg_timezone_names where name = p.timezone),
                    case when p.country = 'JP' then 'Asia/Tokyo' else 'UTC' end)
      into tz from public.profiles p where p.id = uid_self;
    last_day := (cutoff at time zone tz)::date;

    select coalesce(jsonb_agg(jsonb_build_object(
      'id', d.id, 'number', d.day_number, 'date', d.scheduled_date, 'cycle', c.cycle_number,
      'goal', coalesce(nullif(case when p_english then c.goal_summary_en end, ''), nullif(c.goal_summary, ''),
                       nullif(case when p_english then c.title_en end, ''), c.title),
      'title', coalesce(nullif(case when p_english then d.title_en end, ''), d.title),
      'comment', coalesce(nullif(case when p_english then d.coach_message_en end, ''), d.coach_message),
      'tasks', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'title', coalesce(nullif(case when p_english then t.title_en end, ''), nullif(t.title, ''),
            case when t.task_type = 'text_report' then case when p_english then 'Practice note' else '練習メモ' end
                 when p_english then 'Practice task' else '練習課題' end),
          'done', t.is_completed,
          'note', case when t.task_type = 'text_report' then t.completion_note else '' end
        ) order by t.order_index, t.id), '[]')
        from public.coaching_day_tasks t where t.day_id = d.id and t.user_id = uid_self
          and (t.created_at <= cutoff or t.is_completed or t.completion_note <> '')
      )
    ) order by c.cycle_number desc, d.day_number desc), '[]') into days
    from public.coaching_days d join public.coaching_cycles c on c.id = d.cycle_id
    where d.user_id = uid_self and c.user_id = uid_self and (
      d.is_completed or exists (
        select 1 from public.coaching_day_tasks t where t.day_id = d.id and t.user_id = uid_self
          and (t.is_completed or t.completion_note <> '')
      ) or (d.scheduled_date <= last_day and d.created_at <= cutoff and not exists (
        select 1 from public.coaching_days prior where prior.cycle_id = d.cycle_id
          and prior.day_number < d.day_number and not prior.is_completed
      ))
    );
  else
    select jsonb_agg(jsonb_build_object(
      'id', n::text, 'number', n, 'cycle', 1, 'date', null,
      'goal', case when p_english then 'Improvise over a blues in F' else 'Fのブルースでアドリブを弾く' end,
      'title', case when p_english then en else ja end, 'comment', '',
      'tasks', jsonb_build_array(
        jsonb_build_object('title', case when p_english then task_en else task_ja end, 'done', true, 'note', ''),
        jsonb_build_object('title', case when p_english then 'Practice note' else '練習メモ' end,
                           'done', true, 'note', case when p_english then note_en else note_ja end))
    ) order by n desc) into days from (values
      (1, '目標と練習環境', 'Goals and schedule', '初回アンケート', 'First questionnaire',
       '楽器を弾けるのは水曜と日曜です。', 'I can play on Wednesdays and Sundays.'),
      (2, 'ガイドトーンを聴く', 'Hear the guide tones', 'スライドでF7とB♭7の3度・7度を確認', 'Slides · Find the 3rd and 7th of F7 and B♭7',
       'AからA♭への動きを歌えました。', 'I could sing the movement from A to A♭.'),
      (3, 'フレーズを弾く', 'Play a phrase', 'フレーズディフェンスでF7からB♭7へ', 'Phrase Defense · F7 to B♭7',
       'コードが変わるところで少し遅れます。', 'I fall behind at the chord change.')
    ) as sample(n, ja, en, task_ja, task_en, note_ja, note_en);
    examples := case when p_english then
      '["I can only play on Wednesdays and Sundays.", "Let’s use those days for playing and sing the guide tones on the other days.", "I fall behind going from F7 to B♭7.", "Start slowly with just A and A♭, then put them back in the phrase."]'::jsonb
    else
      '["楽器を弾けるのは水曜と日曜だけです。","その2日は演奏課題にして、ほかの日はガイドトーンを歌ってみましょう。","F7からB♭7に移るところで遅れます。","まずはAとA♭の2音だけでゆっくり弾いてから、フレーズに戻してみましょう。"]'::jsonb
    end;
  end if;

  return jsonb_build_object('owner', uid_self, 'archive', archive, 'days', days,
                            'courses', courses, 'examples', examples);
end;
$$;
revoke all on function public.fetch_coaching_read_only(boolean) from public, anon, authenticated;
grant execute on function public.fetch_coaching_read_only(boolean) to authenticated;
