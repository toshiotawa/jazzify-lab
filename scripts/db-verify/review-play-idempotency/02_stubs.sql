
create table if not exists public.coaching_subscriptions (user_id uuid, entitlement_state text);
create table if not exists public.lesson_songs (id uuid primary key, lesson_id uuid, training_goal_set_id uuid, is_training_goal_set boolean, clear_conditions jsonb);
create table if not exists public.ear_training_stages (id uuid primary key, mode text);
create table if not exists public.training_goal_set_items (id uuid primary key default gen_random_uuid(), goal_set_id uuid, training_id uuid, target_rank text, sort_order integer default 0);
create or replace function public.lesson_course_is_coaching_only(p uuid) returns boolean language sql as $$ select false $$;
create or replace function public.lesson_song_is_shareable(p jsonb) returns boolean language sql as $$ select false $$;
create or replace function public.apply_lesson_requirement_play_clear(a uuid, b uuid, c uuid, d text) returns void language sql as $$ select $$;
