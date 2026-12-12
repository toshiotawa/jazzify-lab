
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb, created_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'authenticated') $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
create schema if not exists extensions;
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nickname text, email text, rank text default 'premium', is_admin boolean default false,
  level integer default 1, xp bigint default 0, created_at timestamptz default now(), updated_at timestamptz default now(),
  timezone text default 'Asia/Tokyo', country text default 'JP', preferred_locale text default 'ja'
);
