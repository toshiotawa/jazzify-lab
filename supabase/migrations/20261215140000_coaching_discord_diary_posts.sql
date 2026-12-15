-- One Discord delivery attempt per practice note. Never retry an ambiguous
-- result automatically: Discord may already have accepted the message.
create table public.coaching_discord_diary_posts (
  task_id uuid primary key references public.coaching_day_tasks(id) on delete cascade,
  status text not null default 'unconfirmed' check (status in ('unconfirmed', 'posted', 'not_posted')),
  created_at timestamptz not null default now()
);

alter table public.coaching_discord_diary_posts enable row level security;
revoke all on public.coaching_discord_diary_posts from public, anon, authenticated;
grant select, insert, update on public.coaching_discord_diary_posts to service_role;
