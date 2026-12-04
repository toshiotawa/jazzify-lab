-- Launch modal switch. Set coaching_settings.enabled for key launch_modal.
-- true shows the coaching prompt on app open. false hides it.

alter table public.coaching_settings
  add column if not exists enabled boolean not null default false;

insert into public.coaching_settings (key, audience, enabled)
values ('launch_modal', 'subscribers', true)
on conflict (key) do nothing;
