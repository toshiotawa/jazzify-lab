#!/bin/bash
# Baseline (origin/master functions, without 20261212120000) - reproduces the reported duplicate progression
P="psql -h /tmp -p 55432 -U postgres -d baseline -At -q"
U=11111111-1111-4111-8111-111111111111; C1=c1111111-1111-4111-8111-111111111111
AS="set request.jwt.claim.sub='$U'; set role authenticated;"
$P <<SQL
insert into auth.users(id,email) values ('$U','qa@example.com');
insert into public.profiles(id,nickname,rank,is_admin,timezone,country) values ('$U','qa','coaching',false,'Asia/Tokyo','JP');
insert into public.coaching_cycles(id,user_id,cycle_number,start_date,end_date) values ('$C1','$U',1,current_date-10,current_date+20);
insert into public.coaching_days(id,cycle_id,user_id,day_number,scheduled_date,is_completed,completion_status) values ('d1111111-1111-4111-8111-111111111111','$C1','$U',1,current_date-2,true,'full');
insert into public.coaching_day_tasks(day_id,user_id,order_index,task_type,target_ref_id,launch_config,clear_conditions,is_completed,clear_source) values ('d1111111-1111-4111-8111-111111111111','$U',0,'training','stage-a','{}','{"rank":"B"}',true,'play');
SQL
$P -c "$AS select public.get_or_init_coaching_review_state('$C1') is not null" >/dev/null
K=$($P -c "select current_item_key from public.coaching_block_review_states where cycle_id='$C1'")
r(){ $P -c "select cycle_round from public.coaching_block_review_states where cycle_id='$C1'"; }
echo "start round $(r)"
$P -c "$AS select 1 from (select public.advance_coaching_review_item('$C1','$K','clear','S')) x" >/dev/null; echo "after clear: $(r)"
$P -c "$AS select 1 from (select public.advance_coaching_review_item('$C1','$K','clear','S')) x" >/dev/null; echo "after resend of same clear: $(r)  <- duplicate advanced"
R=$(r)
( $P -c "$AS begin; select 1 from (select public.advance_coaching_review_item('$C1','$K','clear','S')) x; select pg_sleep(1); commit;" >/dev/null ) &
sleep 0.3
( $P -c "$AS select 1 from (select public.advance_coaching_review_item('$C1','$K','clear','S')) x" >/dev/null ) &
wait; echo "concurrent same clear x2: $R -> $(r)"
A=$($P -c "select count(*) from public.coaching_task_attempts")
$P -c "$AS select public.advance_coaching_review_item('$C1','$K','clear','C')->>'reason'"
echo "rank_not_met attempt rows: $(( $($P -c "select count(*) from public.coaching_task_attempts") - A ))"
