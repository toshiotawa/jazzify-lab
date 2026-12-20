-- Coaching billing integrity & resubscribe continuity:
-- 1. Enforce at most one free-preview coaching slide via partial unique index.
-- 2. Evaluate scheduled downgrade / cancel timestamps (`pending_cancel_effective_at`)
--    against DB clock in coaching entitlement checks so delayed Apple downgrade
--    notifications cannot extend access past the scheduled date.
-- 3. Decouple coaching page / read-only preview entry from published course count
--    so 0 public slide courses still allow entering coaching & read-only modes.
-- 4. Preserve in-progress practice cycles on resubscribe instead of forcing
--    completion and restarting from the initial onboarding questionnaire.

-- ---------------------------------------------------------------------------
-- 1. Enforce at most one free-preview slide in public.coaching_slides
-- ---------------------------------------------------------------------------

do $$
declare
  v_keep_slide_id uuid;
begin
  select s.id
    into v_keep_slide_id
  from public.coaching_slides s
  left join public.coaching_slide_courses c on c.id = s.course_id
  where s.is_free_preview is true
  order by
    (s.is_published is true
      and c.is_published is true
      and c.slug not in ('onboarding-questionnaire', 'test-guide-tones', 'test-ii-v-i')
      and coalesce(
        c.audience,
        (
          select cs.audience
          from public.coaching_settings cs
          where cs.key = 'slide_courses_audience'
          limit 1
        ),
        'admins_only'
      ) = 'subscribers') desc,
    c.order_index asc nulls last,
    s.order_index asc nulls last,
    s.id asc
  limit 1;

  if v_keep_slide_id is not null then
    update public.coaching_slides
    set is_free_preview = false
    where is_free_preview is true
      and id <> v_keep_slide_id;
  end if;
end;
$$;

create unique index if not exists coaching_slides_single_free_preview_idx
  on public.coaching_slides ((true))
  where is_free_preview is true;

-- ---------------------------------------------------------------------------
-- 2. Effective coaching entitlement helper (scheduled downgrade / expiry aware)
-- ---------------------------------------------------------------------------

create or replace function public.effective_coaching_entitlement_state(
  p_entitlement_state text,
  p_current_period_ends_at timestamptz,
  p_pending_cancel_effective_at timestamptz,
  p_now timestamptz default pg_catalog.now()
)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_entitlement_state in ('active', 'payment_issue_with_access', 'cancelled_but_active_until_end')
         and p_pending_cancel_effective_at is not null
         and p_pending_cancel_effective_at <= p_now
      then 'expired'
    when p_entitlement_state = 'cancelled_but_active_until_end'
         and p_current_period_ends_at is not null
         and p_current_period_ends_at <= p_now
      then 'expired'
    else p_entitlement_state
  end;
$$;

revoke all on function public.effective_coaching_entitlement_state(text, timestamptz, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.effective_coaching_entitlement_state(text, timestamptz, timestamptz, timestamptz) to authenticated, service_role;

create or replace function public.fetch_own_coaching_entitlement()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select eff.effective_state
    from (
      select
        public.effective_coaching_entitlement_state(
          s.entitlement_state,
          s.current_period_ends_at,
          s.pending_cancel_effective_at,
          pg_catalog.now()
        ) as effective_state,
        s.created_at,
        s.id
      from public.coaching_subscriptions s
      where s.user_id = (select auth.uid())
    ) eff
    order by
      (eff.effective_state in ('active', 'payment_issue_with_access', 'cancelled_but_active_until_end')) desc,
      eff.created_at desc,
      eff.id desc
    limit 1
  ), case when exists (
    select 1 from public.profiles p where p.id = (select auth.uid()) and p.rank::text = 'coaching'
  ) then 'active' else 'none' end);
$$;

revoke all on function public.fetch_own_coaching_entitlement() from public, anon, authenticated;
grant execute on function public.fetch_own_coaching_entitlement() to authenticated;

create or replace function public.coaching_discord_learner(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.discord_premium_entitled(p_user_id) and exists (
    select 1 from public.profiles p where p.id = p_user_id and (
      p.rank::text = 'coaching' or exists (
        select 1 from public.coaching_subscriptions s
        where s.user_id = p.id
          and public.effective_coaching_entitlement_state(
            s.entitlement_state,
            s.current_period_ends_at,
            s.pending_cancel_effective_at,
            pg_catalog.now()
          ) in ('active', 'payment_issue_with_access', 'cancelled_but_active_until_end')
      )
    )
  );
$$;

revoke all on function public.coaching_discord_learner(uuid) from public, anon, authenticated;
grant execute on function public.coaching_discord_learner(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 3. Decouple read-only coaching entry from published slide course count
--    (former subscribers continue to be allowed to read the free preview slide)
-- ---------------------------------------------------------------------------

create or replace function public.is_free_preview_coaching_slide(p_slide_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_is_free_preview boolean;
  v_has_explicit_preview boolean := false;
  v_fallback_slide_id uuid;
begin
  if p_slide_id is null then
    return false;
  end if;

  select s.is_free_preview
    into v_is_free_preview
  from public.coaching_slides s
  join public.coaching_slide_courses c on c.id = s.course_id
  where s.id = p_slide_id
    and s.is_published is true
    and c.is_published is true
    and c.slug not in ('onboarding-questionnaire', 'test-guide-tones', 'test-ii-v-i')
    and coalesce(
      c.audience,
      (
        select cs.audience
        from public.coaching_settings cs
        where cs.key = 'slide_courses_audience'
        limit 1
      ),
      'admins_only'
    ) = 'subscribers';

  if not found then
    return false;
  end if;

  if v_is_free_preview is true then
    return true;
  end if;

  select exists (
    select 1
    from public.coaching_slides s
    join public.coaching_slide_courses c on c.id = s.course_id
    where s.is_published is true
      and s.is_free_preview is true
      and c.is_published is true
      and c.slug not in ('onboarding-questionnaire', 'test-guide-tones', 'test-ii-v-i')
      and coalesce(
        c.audience,
        (
          select cs.audience
          from public.coaching_settings cs
          where cs.key = 'slide_courses_audience'
          limit 1
        ),
        'admins_only'
      ) = 'subscribers'
  ) into v_has_explicit_preview;

  if v_has_explicit_preview then
    return false;
  end if;

  select s.id
    into v_fallback_slide_id
  from public.coaching_slides s
  join public.coaching_slide_courses c on c.id = s.course_id
  where s.is_published is true
    and c.is_published is true
    and c.slug not in ('onboarding-questionnaire', 'test-guide-tones', 'test-ii-v-i')
    and coalesce(
      c.audience,
      (
        select cs.audience
        from public.coaching_settings cs
        where cs.key = 'slide_courses_audience'
        limit 1
      ),
      'admins_only'
    ) = 'subscribers'
  order by c.order_index, c.id, s.order_index, s.id
  limit 1;

  return coalesce(v_fallback_slide_id = p_slide_id, false);
end;
$$;

revoke all on function public.is_free_preview_coaching_slide(uuid) from public, anon, authenticated;
grant execute on function public.is_free_preview_coaching_slide(uuid) to authenticated, service_role;

create or replace function public.fetch_coaching_read_only(p_english boolean default false)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid_self uuid := (select auth.uid());
  archive boolean;
  cutoff timestamptz;
  last_day date;
  tz text;
  courses jsonb;
  days jsonb;
  examples jsonb := '[]'::jsonb;
begin
  if uid_self is null or public.caller_can_read_coaching() then
    raise exception 'read-only coaching unavailable' using errcode = '42501';
  end if;

  select exists (select 1 from public.coaching_cycles where user_id = uid_self)
    or exists (select 1 from public.coaching_messages where user_id = uid_self and deleted_at is null)
    or exists (
      select 1
      from public.coaching_subscriptions s
      where s.user_id = uid_self
        and public.effective_coaching_entitlement_state(
          s.entitlement_state,
          s.current_period_ends_at,
          s.pending_cancel_effective_at,
          pg_catalog.now()
        ) in ('expired', 'payment_issue_no_access')
    )
    into archive;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'title', coalesce(nullif(case when p_english then c.title_en end, ''), c.title),
    'lessons', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', s.id,
        'order_index', s.order_index,
        'title', coalesce(nullif(case when p_english then s.title_en end, ''), s.title),
        'free_preview', public.is_free_preview_coaching_slide(s.id),
        'unlocked', case
          when archive then
            s.order_index <= coalesce((
              select u.max_unlocked_order
              from public.coaching_user_slide_unlocks u
              where u.user_id = uid_self and u.course_id = c.id
            ), 0)
            or exists (
              select 1
              from public.coaching_user_slide_direct_unlocks du
              where du.user_id = uid_self and du.slide_id = s.id
            )
            or exists (
              select 1
              from public.coaching_user_slide_progress pr
              where pr.user_id = uid_self and pr.slide_id = s.id
            )
          else false
        end,
        'cleared', case
          when archive then
            exists (
              select 1
              from public.coaching_user_slide_progress pr
              where pr.user_id = uid_self and pr.slide_id = s.id and pr.is_cleared is true
            )
          else false
        end
      ) order by s.order_index, s.id), '[]'::jsonb)
      from public.coaching_slides s
      where s.course_id = c.id and s.is_published
    )
  ) order by c.order_index, c.id), '[]'::jsonb) into courses
  from public.coaching_slide_courses c
  where c.is_published
    and c.slug not in ('onboarding-questionnaire', 'test-guide-tones', 'test-ii-v-i')
    and coalesce(
      c.audience,
      (
        select cs.audience
        from public.coaching_settings cs
        where cs.key = 'slide_courses_audience'
        limit 1
      ),
      'admins_only'
    ) = 'subscribers';

  if archive then
    select least(pg_catalog.now(), s.current_period_ends_at, s.pending_cancel_effective_at,
                 case when s.entitlement_state <> 'cancelled_but_active_until_end' then s.updated_at end)
      into cutoff from public.coaching_subscriptions s where s.user_id = uid_self
      order by s.created_at desc, s.id desc limit 1;
    cutoff := coalesce(cutoff, pg_catalog.now());
    select coalesce((select name from pg_catalog.pg_timezone_names where name = p.timezone),
                    case when p.country = 'JP' then 'Asia/Tokyo' else 'UTC' end)
      into tz from public.profiles p where p.id = uid_self;
    tz := coalesce(tz, 'UTC');
    last_day := (cutoff at time zone tz)::date;

    select coalesce(jsonb_agg(jsonb_build_object(
      'id', d.id,
      'number', d.day_number,
      'total_days', (select count(*)::int from public.coaching_days cd where cd.cycle_id = c.id),
      'date', d.scheduled_date,
      'cycle', c.cycle_number,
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
        ) order by t.order_index, t.id), '[]'::jsonb)
        from public.coaching_day_tasks t where t.day_id = d.id and t.user_id = uid_self
          and (t.created_at <= cutoff or t.is_completed or t.completion_note <> '')
      )
    ) order by c.cycle_number desc, d.day_number desc), '[]'::jsonb) into days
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
    days := jsonb_build_array(
      jsonb_build_object(
        'id', '3',
        'number', 3,
        'total_days', 14,
        'cycle', 1,
        'date', null,
        'goal', case when p_english then 'Improvise over a blues progression' else 'ブルースでアドリブができるようになる' end,
        'title', case when p_english then 'From guide tones to phrases' else 'ガイドトーンからフレーズへ' end,
        'comment', case when p_english
          then 'Wednesday is one of your instrument days. Review the 3rd and 7th voice-leading from F7 to B♭7 before playing.'
          else '水曜日は楽器を弾ける日ですね。まずはF7→B♭7の3度・7度のつながりを確認してから実践課題に進みましょう。'
        end,
        'tasks', jsonb_build_array(
          jsonb_build_object(
            'title', case when p_english then 'Learn the 12-bar blues progression' else 'ブルースのコード進行を覚えよう' end,
            'done', true,
            'note', ''
          ),
          jsonb_build_object(
            'title', case when p_english then 'Understand guide tones (3rd & 7th)' else 'ガイドトーンを理解しよう' end,
            'done', true,
            'note', ''
          ),
          jsonb_build_object(
            'title', case when p_english then 'Practice in Phrase Defense' else 'フレーズディフェンスで実践' end,
            'done', false,
            'note', ''
          ),
          jsonb_build_object(
            'title', case when p_english then 'Today’s practice note' else '今日の練習メモ' end,
            'done', false,
            'note', ''
          )
        )
      ),
      jsonb_build_object(
        'id', '2',
        'number', 2,
        'total_days', 14,
        'cycle', 1,
        'date', null,
        'goal', case when p_english then 'Improvise over a blues progression' else 'ブルースでアドリブができるようになる' end,
        'title', case when p_english then 'Hear the guide tones' else 'ガイドトーンを聴いて覚える' end,
        'comment', case when p_english
          then 'No instrument needed today. Focus on hearing how the 3rd of F7 moves smoothly down a half step to the 7th of B♭7.'
          else '楽器を使わない日なので、耳で動きを追いましょう。F7の3度（A）からB♭7の7度（A♭）への半音下降を意識してみてください。'
        end,
        'tasks', jsonb_build_array(
          jsonb_build_object(
            'title', case when p_english then 'Slides · 3rd & 7th of F7 and B♭7' else 'スライドでF7とB♭7の3度・7度を確認' end,
            'done', true,
            'note', ''
          ),
          jsonb_build_object(
            'title', case when p_english then 'Today’s practice note' else '今日の練習メモ' end,
            'done', true,
            'note', case when p_english then 'I could sing the A to A♭ movement in time.' else 'AからA♭への半音の動きを歌えるようになりました。' end
          )
        )
      ),
      jsonb_build_object(
        'id', '1',
        'number', 1,
        'total_days', 14,
        'cycle', 1,
        'date', null,
        'goal', case when p_english then 'Improvise over a blues progression' else 'ブルースでアドリブができるようになる' end,
        'title', case when p_english then 'Goals and practice schedule' else '目標と練習環境の確認' end,
        'comment', case when p_english
          then 'Thanks for sharing your schedule! We will line up playing tasks on Wednesdays and Sundays and keep other days light.'
          else 'スケジュール共有ありがとうございます。水曜と日曜に演奏課題をまとめて、ほかの日はスキマ時間で取り組める内容にします。'
        end,
        'tasks', jsonb_build_array(
          jsonb_build_object(
            'title', case when p_english then 'Complete onboarding questionnaire' else '初回アンケートに回答' end,
            'done', true,
            'note', ''
          ),
          jsonb_build_object(
            'title', case when p_english then 'Today’s practice note' else '今日の練習メモ' end,
            'done', true,
            'note', case when p_english then 'I can practice with my instrument on Wednesdays and Sundays.' else '楽器を弾けるのは水曜と日曜です。' end
          )
        )
      )
    );

    examples := case when p_english then
      jsonb_build_array(
        'I can only play my instrument on Wednesdays and Sundays this week.',
        'Let’s schedule your playing tasks on Wednesdays and Sundays, and focus on slides and ear training on the other days.',
        'I can play the blues in F, but B♭ suddenly feels much harder.',
        'Let’s add a drill focused on the guide tones in B♭ next. Start by tracking the chord changes with just the 3rd and 7th.'
      )
    else
      jsonb_build_array(
        '今週は水曜日と日曜日しか楽器を弾けません。',
        'では、水曜日と日曜日に楽器を使う課題をまとめましょう。それ以外の日は、スライドと耳コピを中心に進めていきましょう。',
        'Fのブルースは弾けましたが、B♭になると急に難しくなります。',
        '次はB♭のガイドトーンに絞った課題を追加してみましょう。まずは3度と7度の2音だけでコード進行を追ってみてください。'
      )
    end;
  end if;

  return jsonb_build_object(
    'owner', uid_self,
    'archive', archive,
    'days', days,
    'courses', courses,
    'examples', examples
  );
end;
$$;

revoke all on function public.fetch_coaching_read_only(boolean) from public, anon, authenticated;
grant execute on function public.fetch_coaching_read_only(boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Preserve in-progress practice cycles on resubscribe
-- ---------------------------------------------------------------------------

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

  if v_pref_locale = 'en' then
    v_is_english := true;
  elsif v_pref_locale = 'ja' then
    v_is_english := false;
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

revoke all on function public.coaching_insert_resume_message(uuid) from public, anon, authenticated;
grant execute on function public.coaching_insert_resume_message(uuid) to service_role;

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
  v_resumable_cycle_id uuid;
  v_resumable_created_at timestamptz;
  v_resumable_end_date date;
  v_remaining_days integer := 0;
  v_cycle_number integer;
  v_day_id uuid;
  v_questionnaire_course_id uuid;
  v_questionnaire_slide_id uuid;
  v_inserted_run uuid;
  v_has_any_prior_cycle boolean := false;
  v_has_coach_message boolean := false;
  v_is_prior_contract_resume boolean := false;
begin
  if p_user_id is null or nullif(btrim(coalesce(p_trigger_key, '')), '') is null then
    return jsonb_build_object('ok', false, 'reason', 'invalid_args');
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('coaching_onboarding:' || p_user_id::text));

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
    select 1 from public.coaching_cycles c where c.user_id = p_user_id
  ) into v_has_any_prior_cycle;

  select exists (
    select 1
    from public.coaching_messages m
    where m.user_id = p_user_id
      and m.deleted_at is null
      and m.sender_role in ('coach', 'ai')
  ) into v_has_coach_message;

  -- Find an active cycle that still has unfinished progress (either has incomplete days
  -- or has no days provisioned yet). Resubscribing resumes this cycle instead of marking
  -- it completed and resetting the learner to the initial questionnaire.
  select c.id, c.created_at, c.end_date
    into v_resumable_cycle_id, v_resumable_created_at, v_resumable_end_date
  from public.coaching_cycles c
  where c.user_id = p_user_id
    and c.status = 'active'
    and (
      not exists (select 1 from public.coaching_days d where d.cycle_id = c.id)
      or exists (select 1 from public.coaching_days d where d.cycle_id = c.id and d.is_completed is false)
    )
  order by c.cycle_number desc, c.created_at desc
  limit 1;

  if not p_force_new_block and v_resumable_cycle_id is not null then
    select count(*)::int
      into v_remaining_days
    from public.coaching_days d
    where d.cycle_id = v_resumable_cycle_id
      and d.is_completed is false;

    if v_resumable_end_date is not null and v_resumable_end_date < v_today then
      update public.coaching_cycles
      set end_date = greatest(v_resumable_end_date, v_today + greatest(v_remaining_days - 1, 0)),
          updated_at = pg_catalog.now()
      where id = v_resumable_cycle_id;
    end if;

    update public.coaching_onboarding_runs
    set cycle_id = v_resumable_cycle_id
    where id = v_inserted_run;

    v_is_prior_contract_resume :=
      p_trigger_key like 'sub_reactivate:%'
      or (v_resumable_created_at is not null and v_resumable_created_at < pg_catalog.now() - interval '5 minutes');

    if not v_has_coach_message then
      perform public.coaching_insert_welcome_messages(p_user_id);
    elsif v_is_prior_contract_resume then
      perform public.coaching_insert_resume_message(p_user_id);
    end if;

    return jsonb_build_object('ok', true, 'cycle_id', v_resumable_cycle_id, 'resumed', true);
  end if;

  -- No unfinished active cycle (or forced new block): close finished active cycles and open the next block.
  if p_force_new_block then
    update public.coaching_cycles
    set status = 'completed', updated_at = pg_catalog.now()
    where user_id = p_user_id
      and status = 'active';
  else
    update public.coaching_cycles c
    set status = 'completed', updated_at = pg_catalog.now()
    where c.user_id = p_user_id
      and c.status = 'active'
      and exists (select 1 from public.coaching_days d where d.cycle_id = c.id)
      and not exists (
        select 1 from public.coaching_days d where d.cycle_id = c.id and d.is_completed is false
      );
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
    case when v_has_any_prior_cycle
      then '再開にあたり、現在の目標と練習ペースを確認して次の14日プランを進めましょう。'
      else 'まずは初回アンケートで目標と練習環境を共有しましょう。'
    end,
    case when v_has_any_prior_cycle
      then 'Welcome back! Confirm your current goals and schedule as we build your next 14-day block.'
      else 'Start with the initial questionnaire to share your goals and practice setup.'
    end,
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
    case when v_has_any_prior_cycle then '再開時の目標確認' else '初回アンケート' end,
    case when v_has_any_prior_cycle then 'Goal Check-in on Return' else 'Initial Questionnaire' end,
    case when v_has_any_prior_cycle
      then 'おかえりなさい！これまでの進捗は引き継がれています。現在の目標や練習ペースに変更があれば教えてください。'
      else 'まずは初回アンケートに回答して、あなたのことを教えてください。'
    end,
    case when v_has_any_prior_cycle
      then 'Welcome back! Your past progress is preserved. Share any updates to your goals or practice schedule.'
      else 'Please start by completing the initial questionnaire so we can tailor your plan.'
    end
  )
  returning id into v_day_id;

  if v_questionnaire_slide_id is not null and not v_has_any_prior_cycle then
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
  elsif v_has_any_prior_cycle then
    insert into public.coaching_day_tasks (
      day_id,
      user_id,
      order_index,
      task_type,
      title,
      title_en,
      description,
      description_en,
      is_required
    ) values (
      v_day_id,
      p_user_id,
      1,
      'text_report',
      '現在の目標・練習ペースの確認メモ',
      'Current goal & schedule check-in',
      '前回の続きから取り組みたいことや、今の練習ペースがあれば書いてください（変更がなければ「前回と同じペースで再開」と記入してください）。',
      'Share what you want to focus on next or any schedule changes (or write "Resume at the same pace").',
      true
    );
  end if;

  update public.coaching_onboarding_runs
  set cycle_id = v_cycle_id
  where id = v_inserted_run;

  if not v_has_coach_message then
    perform public.coaching_insert_welcome_messages(p_user_id);
  elsif v_has_any_prior_cycle then
    perform public.coaching_insert_resume_message(p_user_id);
  end if;

  return jsonb_build_object('ok', true, 'cycle_id', v_cycle_id, 'resumed', v_has_any_prior_cycle);
end;
$$;

revoke all on function public.provision_coaching_onboarding(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.provision_coaching_onboarding(uuid, text, boolean) to service_role;

create or replace function public.coaching_subscription_after_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_new_active boolean;
  v_already_activated boolean := false;
  v_activate_key text;
  v_trigger_key text;
begin
  v_new_active := public.effective_coaching_entitlement_state(
    new.entitlement_state,
    new.current_period_ends_at,
    new.pending_cancel_effective_at,
    pg_catalog.now()
  ) in (
    'active',
    'payment_issue_with_access',
    'cancelled_but_active_until_end'
  );

  if not v_new_active then
    return new;
  end if;

  v_activate_key := 'sub_activate:' || new.id::text;

  select exists (
    select 1
    from public.coaching_onboarding_runs r
    where r.trigger_key in (v_activate_key, 'sub_insert:' || new.id::text)
  ) into v_already_activated;

  if tg_op = 'INSERT' or not v_already_activated then
    -- Preserve any unfinished active practice cycle when resubscribing via a new
    -- subscription row; only open a new block if no unfinished cycle exists.
    perform public.provision_coaching_onboarding(new.user_id, v_activate_key, false);
    return new;
  end if;

  if tg_op = 'UPDATE' and old.entitlement_state = 'expired' then
    v_trigger_key := 'sub_reactivate:' || new.id::text || ':' || coalesce(
      to_char(new.current_period_starts_at at time zone 'UTC', 'YYYYMMDDHH24MISS'),
      to_char(pg_catalog.now() at time zone 'UTC', 'YYYYMMDD')
    );
    perform public.provision_coaching_onboarding(new.user_id, v_trigger_key, false);
  end if;

  return new;
end;
$$;
