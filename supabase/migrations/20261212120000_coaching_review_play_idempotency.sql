-- Coaching review progression: per-play idempotency + server-side rank_not_met logging
-- (2026-12-12 re-verification follow-up)
--
-- Additive & backward compatible:
--   * advance_coaching_review_item gains an optional 5th parameter p_play_id uuid default null.
--     Old clients (iOS 1.5.x / current Web) that call it with the 4 named parameters keep working
--     unchanged. The 4-arg overload is dropped in the same transaction so PostgREST resolves both
--     4-param and 5-param named calls to the single new function (no ambiguous overloads).
--   * When p_play_id is given, one play is accepted at most once per (user, cycle):
--       - same play_id resent sequentially  -> idempotent no-op ('duplicate_play': true)
--       - same play_id sent concurrently from separate connections -> serialized by the
--         per-user/cycle advisory lock + state row FOR UPDATE; only the first advances
--       - a genuinely new play_id with a single review candidate -> accepted, advances the round
--     Without p_play_id the legacy item-key guard still applies (unchanged behavior).
--   * rank_not_met detected by this RPC now records one 'condition_failed' row in
--     coaching_task_attempts (scope 'review_item'), aligned with record_coaching_day_task_clear /
--     record_coaching_slide_embedded_task_clear. Logging is wrapped in
--     begin ... exception when others then null; end; so it can never break the legacy response.
--     Current Web/iOS clients only call this RPC after their own rank check passed (client-side
--     failures are sent via record_coaching_task_attempt and never reach this RPC), so exactly one
--     failure row is recorded per play in both current-client and server-only/old-client paths.

-- ---------------------------------------------------------------------------
-- 1. Processed review plays (idempotency ledger)
-- ---------------------------------------------------------------------------

create table if not exists public.coaching_review_advance_plays (
  user_id uuid not null references auth.users (id) on delete cascade,
  cycle_id uuid not null references public.coaching_cycles (id) on delete cascade,
  play_id uuid not null,
  item_key text not null,
  action text not null check (action in ('clear', 'skip')),
  outcome text not null check (outcome in ('advanced', 'rank_not_met')),
  cycle_round integer,
  queue_index integer,
  created_at timestamptz not null default pg_catalog.now(),
  primary key (user_id, cycle_id, play_id)
);

create index if not exists coaching_review_advance_plays_created_idx
  on public.coaching_review_advance_plays (user_id, cycle_id, created_at desc);

alter table public.coaching_review_advance_plays enable row level security;

drop policy if exists coaching_review_advance_plays_owner_read on public.coaching_review_advance_plays;
create policy coaching_review_advance_plays_owner_read on public.coaching_review_advance_plays
  for select to authenticated using (user_id = (select auth.uid()));

revoke all on public.coaching_review_advance_plays from public, anon, authenticated;
grant select on public.coaching_review_advance_plays to authenticated;
grant all on public.coaching_review_advance_plays to service_role;

-- ---------------------------------------------------------------------------
-- 2. advance_coaching_review_item(p_cycle_id, p_expected_item_key, p_action, p_rank, p_play_id)
-- ---------------------------------------------------------------------------

drop function if exists public.advance_coaching_review_item(uuid, text, text, text);

create or replace function public.advance_coaching_review_item(
  p_cycle_id uuid,
  p_expected_item_key text,
  p_action text,
  p_rank text default 'S',
  p_play_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_is_admin boolean := false;
  v_cycle public.coaching_cycles%rowtype;
  v_owner_id uuid;
  v_state public.coaching_block_review_states%rowtype;
  v_item record;
  v_has_item boolean := false;
  v_required_rank text;
  v_goal_set_uuid uuid;
  v_task_row record;
  v_slide_block record;
  v_affected_days uuid[] := array[]::uuid[];
  v_upgraded_steps integer[] := array[]::integer[];
  v_day_id uuid;
  v_day_before_status text;
  v_day_after_status text;
  v_day_number integer;
  v_queue text[] := array[]::text[];
  v_candidate_keys text[] := array[]::text[];
  v_next_queue text[] := array[]::text[];
  v_next_index integer := 0;
  v_next_key text := null;
  v_next_round integer := 1;
  v_fresh_state jsonb;
  v_prev_play public.coaching_review_advance_plays%rowtype;
  v_goal_required_rank text;
begin
  if v_caller is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if p_action not in ('clear', 'skip') then
    raise exception 'invalid action' using errcode = '22023';
  end if;

  select coalesce(p.is_admin, false) into v_is_admin from public.profiles p where p.id = v_caller;

  if not v_is_admin and not public.caller_can_read_coaching() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select c.* into v_cycle from public.coaching_cycles c where c.id = p_cycle_id;
  if v_cycle.id is null then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  v_owner_id := v_cycle.user_id;
  if v_owner_id <> v_caller and not v_is_admin then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('coaching_review:' || v_owner_id::text || ':' || p_cycle_id::text)
  );

  -- Per-play idempotency: the same play is accepted at most once (sequential resend or
  -- concurrent duplicate from another connection, which is serialized by the advisory lock above).
  if p_play_id is not null then
    select pl.*
      into v_prev_play
    from public.coaching_review_advance_plays pl
    where pl.user_id = v_owner_id
      and pl.cycle_id = p_cycle_id
      and pl.play_id = p_play_id;
    if v_prev_play.play_id is not null then
      return jsonb_build_object(
        'ok', v_prev_play.outcome = 'advanced',
        'cleared', false,
        'advanced', false,
        'duplicate_play', true,
        'reason', case when v_prev_play.outcome = 'rank_not_met' then 'rank_not_met' else null end,
        'state', public.get_or_init_coaching_review_state(p_cycle_id)
      );
    end if;
  end if;

  select s.*
    into v_state
  from public.coaching_block_review_states s
  where s.user_id = v_owner_id
    and s.cycle_id = p_cycle_id
  for update;

  if v_state.id is null then
    v_fresh_state := public.get_or_init_coaching_review_state(p_cycle_id);
    select s.*
      into v_state
    from public.coaching_block_review_states s
    where s.user_id = v_owner_id
      and s.cycle_id = p_cycle_id
    for update;
  end if;

  if v_state.id is null or v_state.current_item_key is null then
    return jsonb_build_object(
      'ok', true,
      'advanced', false,
      'state', public.get_or_init_coaching_review_state(p_cycle_id)
    );
  end if;

  -- Idempotency guard: prevent duplicate advances if already moved past expected key
  if v_state.current_item_key is distinct from p_expected_item_key then
    return jsonb_build_object(
      'ok', true,
      'advanced', false,
      'already_advanced', true,
      'state', public.get_or_init_coaching_review_state(p_cycle_id)
    );
  end if;

  select c.*
    into v_item
  from public.coaching_block_review_candidates(v_owner_id, p_cycle_id) c
  where c.item_key = v_state.current_item_key
  limit 1;
  v_has_item := found;

  if p_action = 'clear' and v_has_item then
    -- Enforce target-rank requirements identically to regular coaching task clears
    if not v_is_admin then
      if v_item.task_type = 'training_goal_set' then
        v_goal_set_uuid := public.coaching_try_parse_uuid(
          coalesce(nullif(btrim(coalesce(v_item.launch_config ->> 'goalSetId', '')), ''), v_item.target_ref_id)
        );
        if v_goal_set_uuid is not null
          and not public.training_goal_set_meets_requirements(v_owner_id, v_goal_set_uuid) then
          -- Record rank_not_met attempt (server-side detection; old clients / drift).
          -- Logging must never break the legacy rank_not_met response.
          begin
            v_goal_required_rank := public.coaching_resolve_goal_set_rank_summary(
              v_item.target_ref_id,
              v_item.launch_config,
              v_item.clear_conditions
            );
            insert into public.coaching_task_attempts (
              user_id, scope, cycle_id, review_item_key, task_type, outcome, achieved_rank, required_rank, metrics
            ) values (
              v_owner_id,
              'review_item',
              p_cycle_id,
              v_state.current_item_key,
              coalesce(nullif(btrim(coalesce(v_item.task_type, '')), ''), 'training_goal_set'),
              'condition_failed',
              nullif(btrim(coalesce(p_rank, '')), ''),
              v_goal_required_rank,
              jsonb_build_object('source', 'review_advance_rpc_rank_not_met')
                || case when p_play_id is not null
                     then jsonb_build_object('play_id', p_play_id::text)
                     else '{}'::jsonb end
            );
            if p_play_id is not null then
              insert into public.coaching_review_advance_plays (
                user_id, cycle_id, play_id, item_key, action, outcome, cycle_round, queue_index
              ) values (
                v_owner_id, p_cycle_id, p_play_id, v_state.current_item_key, p_action, 'rank_not_met',
                v_state.cycle_round, v_state.current_index
              )
              on conflict do nothing;
            end if;
          exception when others then
            null;
          end;
          return jsonb_build_object(
            'ok', false,
            'cleared', false,
            'advanced', false,
            'reason', 'rank_not_met',
            'state', public.get_or_init_coaching_review_state(p_cycle_id)
          );
        end if;
      else
        v_required_rank := public.coaching_resolve_required_rank(
          v_item.task_type,
          v_item.target_ref_id,
          v_item.launch_config,
          v_item.clear_conditions
        );
        if v_required_rank is not null
          and not public.coaching_rank_meets_target(p_rank, v_required_rank) then
          -- Record rank_not_met attempt (server-side detection; old clients / drift).
          -- Logging must never break the legacy rank_not_met response.
          begin
            insert into public.coaching_task_attempts (
              user_id, scope, cycle_id, review_item_key, task_type, outcome, achieved_rank, required_rank, metrics
            ) values (
              v_owner_id,
              'review_item',
              p_cycle_id,
              v_state.current_item_key,
              coalesce(nullif(btrim(coalesce(v_item.task_type, '')), ''), 'unknown'),
              'condition_failed',
              nullif(btrim(coalesce(p_rank, '')), ''),
              v_required_rank,
              jsonb_build_object('source', 'review_advance_rpc_rank_not_met')
                || case when p_play_id is not null
                     then jsonb_build_object('play_id', p_play_id::text)
                     else '{}'::jsonb end
            );
            if p_play_id is not null then
              insert into public.coaching_review_advance_plays (
                user_id, cycle_id, play_id, item_key, action, outcome, cycle_round, queue_index
              ) values (
                v_owner_id, p_cycle_id, p_play_id, v_state.current_item_key, p_action, 'rank_not_met',
                v_state.cycle_round, v_state.current_index
              )
              on conflict do nothing;
            end if;
          exception when others then
            null;
          end;
          return jsonb_build_object(
            'ok', false,
            'cleared', false,
            'advanced', false,
            'reason', 'rank_not_met',
            'required_rank', v_required_rank,
            'achieved_rank', p_rank,
            'state', public.get_or_init_coaching_review_state(p_cycle_id)
          );
        end if;
      end if;
    end if;

    -- Upgrade all matching unmastered direct day tasks in this block's completed steps
    for v_task_row in
      select t.id, t.day_id
      from public.coaching_day_tasks t
      join public.coaching_days d on d.id = t.day_id
      where d.cycle_id = p_cycle_id
        and d.user_id = v_owner_id
        and d.is_completed is true
        and d.scheduled_date <= public.coaching_user_local_today(v_owner_id)
        and t.user_id = v_owner_id
        and t.task_type = v_item.task_type
        and public.coaching_review_item_key(t.task_type, t.target_ref_id, t.launch_config, t.clear_conditions) = v_item.item_key
        and (t.is_completed is not true or t.clear_source in ('skip', 'partial', 'force'))
    loop
      update public.coaching_day_tasks
      set
        is_completed = true,
        completed_at = coalesce(completed_at, pg_catalog.now()),
        clear_source = 'play',
        best_rank = coalesce(nullif(btrim(p_rank), ''), best_rank),
        updated_at = pg_catalog.now()
      where id = v_task_row.id;

      if not (v_task_row.day_id = any(v_affected_days)) then
        v_affected_days := array_append(v_affected_days, v_task_row.day_id);
      end if;
    end loop;

    -- Upgrade all matching slide-embedded game tasks appearing in this block's completed steps
    for v_slide_block in
      select
        t.id as coaching_task_id,
        t.day_id,
        s.id as slide_id,
        btrim(coalesce(b.elem ->> 'id', '')) as block_id
      from public.coaching_day_tasks t
      join public.coaching_days d on d.id = t.day_id
      join public.coaching_slides s on s.id = t.slide_id and s.is_published is true
      cross join lateral jsonb_array_elements(coalesce(s.blocks, '[]'::jsonb)) as b(elem)
      where d.cycle_id = p_cycle_id
        and d.user_id = v_owner_id
        and d.is_completed is true
        and d.scheduled_date <= public.coaching_user_local_today(v_owner_id)
        and t.user_id = v_owner_id
        and t.task_type = 'slide'
        and b.elem ->> 'type' = 'game_task'
        and nullif(btrim(coalesce(b.elem ->> 'id', '')), '') is not null
        and public.coaching_review_item_key(
          btrim(coalesce(b.elem ->> 'task_type', '')),
          nullif(btrim(coalesce(b.elem ->> 'target_ref_id', '')), ''),
          coalesce(b.elem -> 'launch_config', '{}'::jsonb),
          coalesce(b.elem -> 'clear_conditions', '{}'::jsonb)
        ) = v_item.item_key
    loop
      -- Task-scoped embedded progress -> 'play'
      insert into public.coaching_slide_embedded_task_progress (
        user_id, slide_id, block_id, coaching_task_id, is_completed, completed_at, clear_source, best_rank, updated_at
      ) values (
        v_owner_id, v_slide_block.slide_id, v_slide_block.block_id, v_slide_block.coaching_task_id, true, pg_catalog.now(), 'play', nullif(btrim(p_rank), ''), pg_catalog.now()
      )
      on conflict (user_id, slide_id, block_id, coaching_task_id) where coaching_task_id is not null
      do update set
        is_completed = true,
        clear_source = 'play',
        best_rank = coalesce(excluded.best_rank, public.coaching_slide_embedded_task_progress.best_rank),
        updated_at = pg_catalog.now();

      -- Slide-level embedded progress -> 'play'
      insert into public.coaching_slide_embedded_task_progress (
        user_id, slide_id, block_id, coaching_task_id, is_completed, completed_at, clear_source, best_rank, updated_at
      ) values (
        v_owner_id, v_slide_block.slide_id, v_slide_block.block_id, null, true, pg_catalog.now(), 'play', nullif(btrim(p_rank), ''), pg_catalog.now()
      )
      on conflict (user_id, slide_id, block_id) where coaching_task_id is null
      do update set
        is_completed = true,
        clear_source = 'play',
        best_rank = coalesce(excluded.best_rank, public.coaching_slide_embedded_task_progress.best_rank),
        updated_at = pg_catalog.now();

      if not (v_slide_block.day_id = any(v_affected_days)) then
        v_affected_days := array_append(v_affected_days, v_slide_block.day_id);
      end if;

      select d.completion_status, d.day_number
        into v_day_before_status, v_day_number
      from public.coaching_days d
      where d.id = v_slide_block.day_id;

      perform public.coaching_refresh_slide_completion(v_owner_id, v_slide_block.slide_id);

      select d.completion_status
        into v_day_after_status
      from public.coaching_days d
      where d.id = v_slide_block.day_id;

      if v_day_before_status = 'partial' and v_day_after_status = 'full' and not (v_day_number = any(v_upgraded_steps)) then
        v_upgraded_steps := array_append(v_upgraded_steps, v_day_number);
      end if;
    end loop;

    -- Refresh affected days & detect partial -> full upgrades
    foreach v_day_id in array v_affected_days loop
      select d.completion_status, d.day_number
        into v_day_before_status, v_day_number
      from public.coaching_days d
      where d.id = v_day_id;

      perform public.coaching_refresh_day_completion(v_day_id);

      select d.completion_status
        into v_day_after_status
      from public.coaching_days d
      where d.id = v_day_id;

      if v_day_before_status = 'partial' and v_day_after_status = 'full' and not (v_day_number = any(v_upgraded_steps)) then
        v_upgraded_steps := array_append(v_upgraded_steps, v_day_number);
      end if;
    end loop;
  end if;

  -- Advance queue pointer (for both 'clear' and 'skip'; skip never modifies source tasks)
  select coalesce(array_agg(elem order by ord), array[]::text[])
    into v_queue
  from jsonb_array_elements_text(coalesce(v_state.queue, '[]'::jsonb)) with ordinality as q(elem, ord);

  select coalesce(array_agg(c.item_key), array[]::text[])
    into v_candidate_keys
  from public.coaching_block_review_candidates(v_owner_id, p_cycle_id) c;

  v_next_index := v_state.current_index + 1;
  v_next_round := v_state.cycle_round;

  -- Skip over any deleted/invalidated keys remaining in the current queue
  while v_next_index < coalesce(array_length(v_queue, 1), 0)
    and not (v_queue[v_next_index + 1] = any(v_candidate_keys)) loop
    v_next_index := v_next_index + 1;
  end loop;

  if v_next_index < coalesce(array_length(v_queue, 1), 0) then
    v_next_queue := v_queue;
    v_next_key := v_queue[v_next_index + 1];
  elsif coalesce(array_length(v_candidate_keys, 1), 0) > 0 then
    -- Completed the round (or next item removed): start a new randomized round endlessly
    select coalesce(array_agg(k order by pg_catalog.random()), array[]::text[])
      into v_next_queue
    from unnest(v_candidate_keys) as k;

    -- Avoid repeating the exact same item back-to-back across round boundary when 2+ items exist
    if array_length(v_next_queue, 1) > 1 and v_next_queue[1] = p_expected_item_key then
      v_next_queue := v_next_queue[2:array_length(v_next_queue, 1)] || array[v_next_queue[1]];
    end if;

    v_next_index := 0;
    v_next_key := v_next_queue[1];
    v_next_round := v_state.cycle_round + 1;
  else
    v_next_queue := array[]::text[];
    v_next_index := 0;
    v_next_key := null;
  end if;

  if p_play_id is not null then
    insert into public.coaching_review_advance_plays (
      user_id, cycle_id, play_id, item_key, action, outcome, cycle_round, queue_index
    ) values (
      v_owner_id, p_cycle_id, p_play_id, v_state.current_item_key, p_action, 'advanced',
      v_state.cycle_round, v_state.current_index
    );
  end if;

  update public.coaching_block_review_states
  set
    queue = to_jsonb(v_next_queue),
    current_index = v_next_index,
    current_item_key = v_next_key,
    known_item_keys = to_jsonb(v_candidate_keys),
    cycle_round = v_next_round,
    updated_at = pg_catalog.now()
  where id = v_state.id;

  v_fresh_state := public.get_or_init_coaching_review_state(p_cycle_id);

  return jsonb_build_object(
    'ok', true,
    'advanced', true,
    'action', p_action,
    'play_id', p_play_id,
    'upgraded_step_numbers', to_jsonb(v_upgraded_steps),
    'state', v_fresh_state
  );
end;
$$;

revoke all on function public.advance_coaching_review_item(uuid, text, text, text, uuid) from public, anon;
grant execute on function public.advance_coaching_review_item(uuid, text, text, text, uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
