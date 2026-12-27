-- The public demo is self-contained. Only authenticated training reads these presets.
create table public.balloon_long_tone_presets (
  id text primary key,
  category text not null unique check (category in ('white', 'black', 'mixed')),
  notes text[] not null check (
    array_ndims(notes) = 1 and cardinality(notes) between 1 and 128
    and array_position(notes, null) is null
    and position(',' in array_to_string(notes, '')) = 0
    and array_to_string(notes, ',') ~ '^[A-G][#b]?[3-6](,[A-G][#b]?[3-6])*$'
  ),
  note_order text not null default 'random' check (note_order in ('random', 'ordered')),
  duration_seconds integer not null default 60 check (duration_seconds between 1 and 3600),
  allow_octaves boolean not null default true,
  transpose integer not null default 0 check (transpose in (-21,-14,-12,-9,-7,-5,-2,0,3,5,7,12))
);
alter table public.balloon_long_tone_presets enable row level security;
revoke all on public.balloon_long_tone_presets from public, anon, authenticated;
grant select on public.balloon_long_tone_presets to authenticated;
grant all on public.balloon_long_tone_presets to service_role;
create policy "Read balloon training presets" on public.balloon_long_tone_presets
  for select to authenticated using (true);

insert into public.balloon_long_tone_presets(id, category, notes) values
  ('white', 'white', array['C4','D4','E4','F4','G4','A4','B4']),
  ('black', 'black', array['C#4','D#4','F#4','G#4','A#4']),
  ('mixed', 'mixed', array['C4','C#4','D4','D#4','E4','F4','F#4','G4','G#4','A4','A#4','B4']);

-- Use the existing training task and review RPCs, without manufacturing a letter rank.
-- All other rank behavior matches 20261205173000_coaching_target_rank_rules.
create or replace function public.coaching_resolve_required_rank(
  p_task_type text,
  p_target_ref_id text,
  p_launch_config jsonb,
  p_clear_conditions jsonb
)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_raw_rank text := upper(btrim(coalesce(p_clear_conditions ->> 'rank', '')));
  v_mode text;
begin
  if p_task_type = 'training' then
    if p_launch_config ->> 'miniGame' = 'balloon_long_tone' then
      return null;
    end if;
    if v_raw_rank in ('SS', 'S', 'A', 'B', 'C', 'D', 'E', 'F') then
      return v_raw_rank;
    end if;
    return 'C';
  end if;

  if p_task_type = 'ear_training' then
    v_mode := public.coaching_resolve_ear_training_mode(p_target_ref_id, p_launch_config);
    if v_mode = 'chord_precision' then
      if v_raw_rank in ('S', 'A', 'B', 'C') then
        return v_raw_rank;
      end if;
      return 'B';
    end if;
    -- OSMD and other ear_training modes have no target rank
    return null;
  end if;

  -- Phrase Defense (`defense`) and all other modes have no target rank
  return null;
end;
$$;
