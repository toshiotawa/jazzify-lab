#!/bin/bash
# Real PostgreSQL 17 verification for advance_coaching_review_item(p_play_id) + rank_not_met logging
set -u
P="psql -h /tmp -p 55432 -U postgres -d ${DB:-postgres} -At -q -v ON_ERROR_STOP=1"
U=11111111-1111-4111-8111-111111111111
C1=c1111111-1111-4111-8111-111111111111   # 1 candidate
C2=c2222222-2222-4222-8222-222222222222   # 2 candidates
PASS=0; FAIL=0
ok(){ if [ "$2" = "$3" ]; then PASS=$((PASS+1)); echo "PASS: $1 ($2)"; else FAIL=$((FAIL+1)); echo "FAIL: $1 expected=[$3] got=[$2]"; fi; }
AS="set request.jwt.claim.sub='$U'; set role authenticated;"
call(){ $P -c "$AS select public.advance_coaching_review_item($1)::text" | tail -1; }
st(){ $P -c "select cycle_round||'/'||current_index||'/'||coalesce(current_item_key,'') from public.coaching_block_review_states where cycle_id='$1'"; }
round(){ $P -c "select cycle_round from public.coaching_block_review_states where cycle_id='$1'"; }
attempts(){ $P -c "select count(*) from public.coaching_task_attempts where cycle_id='$1' and outcome='condition_failed' and scope='review_item'"; }

$P <<SQL
truncate public.coaching_task_attempts, public.coaching_review_advance_plays, public.coaching_block_review_states cascade;
delete from public.coaching_day_tasks; delete from public.coaching_days; delete from public.coaching_cycles;
delete from public.profiles; delete from auth.users; delete from public.qa_goal_ok;
insert into auth.users(id,email) values ('$U','qa@example.com');
insert into public.profiles(id,nickname,rank,is_admin,timezone,country) values ('$U','qa','coaching',false,'Asia/Tokyo','JP');
insert into public.coaching_cycles(id,user_id,cycle_number,start_date,end_date) values
 ('$C1','$U',1,current_date-10,current_date+20), ('$C2','$U',2,current_date-10,current_date+20);
insert into public.coaching_days(id,cycle_id,user_id,day_number,scheduled_date,is_completed,completion_status) values
 ('d1111111-1111-4111-8111-111111111111','$C1','$U',1,current_date-2,true,'full'),
 ('d2222222-2222-4222-8222-222222222222','$C2','$U',1,current_date-2,true,'full');
insert into public.coaching_day_tasks(day_id,user_id,order_index,task_type,target_ref_id,launch_config,clear_conditions,is_completed,clear_source) values
 ('d1111111-1111-4111-8111-111111111111','$U',0,'training','stage-a','{}','{"rank":"B"}',true,'play'),
 ('d2222222-2222-4222-8222-222222222222','$U',0,'training','stage-b','{}','{"rank":"B"}',true,'play'),
 ('d2222222-2222-4222-8222-222222222222','$U',1,'training','stage-c','{}','{"rank":"B"}',true,'play');
SQL
$P -c "$AS select public.get_or_init_coaching_review_state('$C1') is not null" >/dev/null
$P -c "$AS select public.get_or_init_coaching_review_state('$C2') is not null" >/dev/null
K1=$($P -c "select current_item_key from public.coaching_block_review_states where cycle_id='$C1'")
echo "C1 initial state: $(st $C1)  (1 candidate)"

ok "single overload of advance_coaching_review_item" "$($P -c "select count(*) from pg_proc where proname='advance_coaching_review_item'")" "1"
ok "anon cannot execute" "$($P -c "select has_function_privilege('anon','public.advance_coaching_review_item(uuid,text,text,text,uuid)','execute')")" "f"
ok "authenticated can execute" "$($P -c "select has_function_privilege('authenticated','public.advance_coaching_review_item(uuid,text,text,text,uuid)','execute')")" "t"

# --- 1 candidate: same play id from 2 concurrent connections -> advances once
R0=$(round $C1)
PA=aaaaaaaa-0000-4000-8000-000000000001
( $P -c "$AS begin; select (public.advance_coaching_review_item('$C1','$K1','clear','S','$PA')->>'advanced'); select pg_sleep(1.5); commit;" > /tmp/conc1.out 2>&1 ) &
sleep 0.4
( $P -c "$AS select (public.advance_coaching_review_item('$C1','$K1','clear','S','$PA')::jsonb - 'state')::text" > /tmp/conc2.out 2>&1 ) &
wait
echo "  conn1: $(tr '\n' ' ' < /tmp/conc1.out)"; echo "  conn2: $(tr '\n' ' ' < /tmp/conc2.out)"
ok "1-cand concurrent same play: round advanced exactly once" "$(( $(round $C1) - R0 ))" "1"
ok "1-cand concurrent same play: second is duplicate_play" "$(grep -c '"duplicate_play": true' /tmp/conc2.out)" "1"
ok "ledger rows for play A" "$($P -c "select count(*) from public.coaching_review_advance_plays where play_id='$PA'")" "1"

# --- sequential resend of the same play id -> no-op
R1=$(round $C1)
OUT=$(call "'$C1','$K1','clear','S','$PA'")
ok "1-cand sequential resend same play: advanced=false" "$(echo "$OUT" | $P -c "select ('$OUT'::jsonb->>'advanced')")" "false"
ok "1-cand sequential resend same play: ok=true (idempotent)" "$($P -c "select ('$OUT'::jsonb->>'ok')")" "true"
ok "1-cand sequential resend same play: round unchanged" "$(round $C1)" "$R1"

# --- genuine next play (new id) -> accepted
PB=bbbbbbbb-0000-4000-8000-000000000002
OUT=$(call "'$C1','$K1','clear','S','$PB'")
ok "1-cand new play id: advanced=true" "$($P -c "select ('$OUT'::jsonb->>'advanced')")" "true"
ok "1-cand new play id: round +1" "$(( $(round $C1) - R1 ))" "1"

# --- two different genuine plays concurrently -> both accepted (2 real plays)
R2=$(round $C1)
( $P -c "$AS begin; select 1 from (select public.advance_coaching_review_item('$C1','$K1','clear','S','cccccccc-0000-4000-8000-000000000003')) x; select pg_sleep(1); commit;" >/dev/null 2>&1 ) &
sleep 0.3
( $P -c "$AS select 1 from (select public.advance_coaching_review_item('$C1','$K1','clear','S','dddddddd-0000-4000-8000-000000000004')) x" >/dev/null 2>&1 ) &
wait
ok "1-cand two distinct concurrent plays: round +2" "$(( $(round $C1) - R2 ))" "2"

# --- legacy 4-arg named call (old iOS / Web without p_play_id) still works
R3=$(round $C1)
OUT=$($P -c "$AS select public.advance_coaching_review_item(p_cycle_id => '$C1', p_expected_item_key => '$K1', p_action => 'clear', p_rank => 'S')::text" | tail -1)
ok "legacy 4-param named call: ok=true advanced=true" "$($P -c "select ('$OUT'::jsonb->>'ok')||'/'||('$OUT'::jsonb->>'advanced')")" "true/true"
ok "legacy 4-param named call: round +1" "$(( $(round $C1) - R3 ))" "1"

# --- rank_not_met (required B, achieved C) with play id
R4=$(round $C1); A0=$(attempts $C1)
PR=eeeeeeee-0000-4000-8000-000000000005
OUT=$(call "'$C1','$K1','clear','C','$PR'")
ok "rank_not_met: ok=false reason=rank_not_met" "$($P -c "select ('$OUT'::jsonb->>'ok')||'/'||('$OUT'::jsonb->>'reason')")" "false/rank_not_met"
ok "rank_not_met: progression rejected (round unchanged)" "$(round $C1)" "$R4"
ok "rank_not_met: exactly 1 condition_failed row" "$(( $(attempts $C1) - A0 ))" "1"
ok "rank_not_met row content" "$($P -c "select task_type||'/'||achieved_rank||'/'||required_rank||'/'||(metrics->>'source')||'/'||(metrics->>'play_id') from public.coaching_task_attempts where cycle_id='$C1' order by created_at desc limit 1")" "training/C/B/review_advance_rpc_rank_not_met/$PR"
OUT=$(call "'$C1','$K1','clear','C','$PR'")
ok "rank_not_met resend same play: duplicate, still rank_not_met, no extra row" "$($P -c "select ('$OUT'::jsonb->>'duplicate_play')||'/'||('$OUT'::jsonb->>'reason')")/$(( $(attempts $C1) - A0 ))" "true/rank_not_met/1"
# server-only / old client path (no play id)
OUT=$($P -c "$AS select public.advance_coaching_review_item('$C1','$K1','clear','C')::text" | tail -1)
ok "old-client rank_not_met (no play id): rejected + 1 more row" "$($P -c "select ('$OUT'::jsonb->>'reason')")/$(( $(attempts $C1) - A0 ))" "rank_not_met/2"
ok "rank_not_met never advanced" "$(round $C1)" "$R4"

# --- logging failure must not break legacy response: make inserts fail via a trigger
$P -c "create or replace function public.qa_fail_insert() returns trigger language plpgsql as \$\$ begin raise exception 'boom'; end \$\$; create trigger qa_fail before insert on public.coaching_task_attempts for each row execute function public.qa_fail_insert();"
OUT=$(call "'$C1','$K1','clear','C','ffffffff-0000-4000-8000-000000000006'")
ok "logging failure still returns rank_not_met response" "$($P -c "select ('$OUT'::jsonb->>'ok')||'/'||('$OUT'::jsonb->>'reason')")" "false/rank_not_met"
$P -c "drop trigger qa_fail on public.coaching_task_attempts; drop function public.qa_fail_insert();"

# --- 2 candidates: resend of previous play id -> no-op
S2=$(st $C2); K2a=$($P -c "select current_item_key from public.coaching_block_review_states where cycle_id='$C2'")
echo "C2 initial state: $S2  (2 candidates)"
PC=12121212-0000-4000-8000-000000000007
OUT=$(call "'$C2','$K2a','clear','S','$PC'")
ok "2-cand first play advanced" "$($P -c "select ('$OUT'::jsonb->>'advanced')")" "true"
S2b=$(st $C2)
OUT=$(call "'$C2','$K2a','clear','S','$PC'")
ok "2-cand resend previous play id: no-op (duplicate_play)" "$($P -c "select coalesce('$OUT'::jsonb->>'duplicate_play','false')||'/'||('$OUT'::jsonb->>'advanced')")" "true/false"
ok "2-cand state unchanged after resend" "$(st $C2)" "$S2b"
OUT=$($P -c "$AS select public.advance_coaching_review_item('$C2','$K2a','clear','S')::text" | tail -1)
ok "2-cand legacy resend of previous key: already_advanced no-op" "$($P -c "select ('$OUT'::jsonb->>'already_advanced')||'/'||('$OUT'::jsonb->>'advanced')")" "true/false"
ok "2-cand state unchanged after legacy resend" "$(st $C2)" "$S2b"

# --- skip (no play id) still works
K2b=$($P -c "select current_item_key from public.coaching_block_review_states where cycle_id='$C2'")
OUT=$($P -c "$AS select public.advance_coaching_review_item('$C2','$K2b','skip')::text" | tail -1)
ok "skip without play id advances" "$($P -c "select ('$OUT'::jsonb->>'action')||'/'||('$OUT'::jsonb->>'advanced')")" "skip/true"

# --- training_goal_set rank_not_met (server-side goal check) with play id
C3=c3333333-3333-4333-8333-333333333333; G=99999999-9999-4999-8999-999999999999
$P <<SQL
insert into public.coaching_cycles(id,user_id,cycle_number,start_date,end_date) values ('$C3','$U',3,current_date-10,current_date+20);
insert into public.coaching_days(id,cycle_id,user_id,day_number,scheduled_date,is_completed,completion_status) values ('d3333333-3333-4333-8333-333333333333','$C3','$U',1,current_date-2,true,'full');
insert into public.coaching_day_tasks(day_id,user_id,order_index,task_type,target_ref_id,launch_config,clear_conditions,is_completed,clear_source) values ('d3333333-3333-4333-8333-333333333333','$U',0,'training_goal_set','$G','{"goalSetId":"$G"}','{}',true,'play');
insert into public.qa_goal_ok values ('$U','$G',false);
SQL
$P -c "$AS select public.get_or_init_coaching_review_state('$C3') is not null" >/dev/null
K3=$($P -c "select current_item_key from public.coaching_block_review_states where cycle_id='$C3'"); R5=$(round $C3)
OUT=$(call "'$C3','$K3','clear','S','34343434-0000-4000-8000-000000000008'")
ok "goal-set rank_not_met: rejected, 1 row, round unchanged" "$($P -c "select ('$OUT'::jsonb->>'reason')")/$(attempts $C3)/$(round $C3)" "rank_not_met/1/$R5"
ok "goal-set rank_not_met row task_type" "$($P -c "select task_type||'/'||(metrics->>'source') from public.coaching_task_attempts where cycle_id='$C3'")" "training_goal_set/review_advance_rpc_rank_not_met"
$P -c "update public.qa_goal_ok set ok=true where goal_set_id='$G'"
OUT=$(call "'$C3','$K3','clear','S','56565656-0000-4000-8000-000000000009'")
ok "goal-set met with new play id: advanced, no extra row" "$($P -c "select ('$OUT'::jsonb->>'advanced')")/$(attempts $C3)/$(( $(round $C3) - R5 ))" "true/1/1"

echo "RESULT: $PASS passed, $FAIL failed"
