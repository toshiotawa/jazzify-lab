
create table if not exists public.qa_goal_ok (user_id uuid, goal_set_id uuid, ok boolean);
create or replace function public.training_goal_set_meets_requirements(p_user_id uuid, p_goal_set_id uuid) returns boolean
language sql stable as $$ select coalesce((select ok from public.qa_goal_ok where user_id = p_user_id and goal_set_id = p_goal_set_id), false) $$;
