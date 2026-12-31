-- Let signed-out visitors load the same free lesson preview as logged-in
-- users who have not subscribed. Personal archive history stays authenticated-only.

create or replace function public.fetch_coaching_slide_effective_audience()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (
      select 1
      from public.coaching_slide_courses c
      where c.is_published is true
        and coalesce(
          c.audience,
          (
            select s.audience
            from public.coaching_settings s
            where s.key = 'slide_courses_audience'
            limit 1
          ),
          'admins_only'
        ) = 'subscribers'
    ) then 'subscribers'
    else 'admins_only'
  end;
$$;

revoke all on function public.fetch_coaching_slide_effective_audience() from public, anon, authenticated;
grant execute on function public.fetch_coaching_slide_effective_audience() to anon, authenticated, service_role;

grant execute on function public.is_free_preview_coaching_slide(uuid) to anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fetch_coaching_free_preview_slide(p_slide_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_slide public.coaching_slides%rowtype;
  v_enriched_blocks jsonb := '[]'::jsonb;
  v_questions jsonb := '[]'::jsonb;
  v_block jsonb;
  v_block_type text;
  v_block_task_type text;
  v_block_target_ref text;
  v_block_launch jsonb;
  v_block_clear jsonb;
  v_ear_mode text;
  v_resolved_rank text;
  v_q jsonb;
  v_opts jsonb;
  v_i integer;
begin
  if not public.is_free_preview_coaching_slide(p_slide_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select s.*
    into v_slide
  from public.coaching_slides s
  where s.id = p_slide_id;

  if v_slide.id is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  for v_i in 0 .. coalesce(jsonb_array_length(v_slide.blocks), 0) - 1 loop
    v_block := v_slide.blocks -> v_i;
    v_block_type := coalesce(v_block ->> 'type', '');
    if v_block_type = 'game_task' then
      v_block_task_type := btrim(coalesce(v_block ->> 'task_type', ''));
      v_block_target_ref := nullif(btrim(coalesce(v_block ->> 'target_ref_id', '')), '');
      v_block_launch := coalesce(v_block -> 'launch_config', '{}'::jsonb);
      v_block_clear := coalesce(v_block -> 'clear_conditions', '{}'::jsonb);
      v_ear_mode := null;
      v_resolved_rank := null;

      if v_block_task_type = 'ear_training' then
        v_ear_mode := public.coaching_resolve_ear_training_mode(v_block_target_ref, v_block_launch);
        v_resolved_rank := public.coaching_resolve_required_rank(
          v_block_task_type,
          v_block_target_ref,
          v_block_launch,
          v_block_clear
        );
      elsif v_block_task_type = 'training' then
        v_resolved_rank := public.coaching_resolve_required_rank(
          v_block_task_type,
          v_block_target_ref,
          v_block_launch,
          v_block_clear
        );
      elsif v_block_task_type = 'training_goal_set' then
        v_resolved_rank := public.coaching_resolve_goal_set_rank_summary(
          v_block_target_ref,
          v_block_launch,
          v_block_clear
        );
      end if;

      v_block := v_block || jsonb_build_object(
        'ear_training_mode', v_ear_mode,
        'resolved_target_rank', v_resolved_rank
      );
    end if;
    v_enriched_blocks := v_enriched_blocks || jsonb_build_array(v_block);
  end loop;

  for v_i in 0 .. coalesce(jsonb_array_length(v_slide.quiz_questions), 0) - 1 loop
    v_q := v_slide.quiz_questions -> v_i;
    v_opts := coalesce(v_q -> 'options', '[]'::jsonb);
    v_questions := v_questions || jsonb_build_array(
      jsonb_build_object(
        'id', v_q -> 'id',
        'prompt', v_q -> 'prompt',
        'prompt_en', case when jsonb_typeof(v_q -> 'prompt_en') = 'string' then v_q -> 'prompt_en' end,
        'options', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'id', opt -> 'id',
            'label', opt -> 'label',
            'label_en', case when jsonb_typeof(opt -> 'label_en') = 'string' then opt -> 'label_en' end
          ) order by pos), '[]'::jsonb)
          from jsonb_array_elements(v_opts) with ordinality as choices(opt, pos)
        )
      )
    );
  end loop;

  return jsonb_build_object(
    'id', v_slide.id,
    'course_id', v_slide.course_id,
    'order_index', v_slide.order_index,
    'title', v_slide.title,
    'title_en', v_slide.title_en,
    'i18n', coalesce(v_slide.i18n, '{}'::jsonb),
    'blocks', v_enriched_blocks,
    'quiz_questions', v_questions
  );
end;
$function$;

revoke all on function public.fetch_coaching_free_preview_slide(uuid) from public, anon, authenticated;
grant execute on function public.fetch_coaching_free_preview_slide(uuid) to anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fetch_coaching_read_only(p_english boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if uid_self is not null and public.caller_can_read_coaching() then
    raise exception 'read-only coaching unavailable' using errcode = '42501';
  end if;

  if uid_self is null then
    archive := false;
  else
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
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'title', coalesce(nullif(case when p_english then c.title_en end, ''), c.title),
    'title_ja', c.title,
    'title_en', c.title_en,
    'category', coalesce(nullif(case when p_english then c.category_en end, ''), c.category),
    'category_ja', c.category,
    'category_en', c.category_en,
    'description', coalesce(nullif(case when p_english then c.description_en end, ''), c.description),
    'description_ja', c.description,
    'description_en', c.description_en,
    'i18n', coalesce(c.i18n, '{}'::jsonb),
    'lessons', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', s.id,
        'order_index', s.order_index,
        'title', coalesce(nullif(case when p_english then s.title_en end, ''), s.title),
        'title_ja', s.title,
        'title_en', s.title_en,
        'i18n', coalesce(s.i18n, '{}'::jsonb),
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
        'Jazz is new to me. I want to join sessions and improvise freely.',
        'Got it! I’ll put a plan together, so please wait a moment. First, tell me about your experience. Please answer the onboarding questionnaire.'
      )
    else
      jsonb_build_array(
        'ジャズは初めてです。セッションに参加したり、自由にアドリブをしてみたいです',
        '承知しました！これからプランを組みますので少々お待ちください。まずはあなたのご経験を教えてください。初回アンケートにお答えください。'
      )
    end;
  end if;

  return jsonb_build_object(
    'owner', coalesce(uid_self, '00000000-0000-0000-0000-000000000000'::uuid),
    'archive', archive,
    'days', days,
    'courses', courses,
    'examples', examples
  );
end;
$function$;

revoke all on function public.fetch_coaching_read_only(boolean) from public, anon, authenticated;
grant execute on function public.fetch_coaching_read_only(boolean) to anon, authenticated;
