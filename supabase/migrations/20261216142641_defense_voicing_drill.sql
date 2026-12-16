BEGIN;

ALTER TABLE public.defense_stages
  ADD COLUMN voicing_drill jsonb,
  ADD CONSTRAINT defense_stages_voicing_drill_check CHECK (
    CASE
      WHEN voicing_drill IS NULL THEN true
      WHEN play_style IS DISTINCT FROM 'chord_voicing'
        OR attack_trigger IS DISTINCT FROM 'measure'
        OR audio_registration_mode IS DISTINCT FROM 'single_source'
        OR audio_url IS NULL OR btrim(audio_url) = ''
        OR melody_audio_url IS NOT NULL
        OR call_response_bars IS NOT NULL OR call_response_response_bars IS NOT NULL
        THEN false
      WHEN jsonb_typeof(voicing_drill) IS DISTINCT FROM 'object'
        OR jsonb_typeof(voicing_drill -> 'rounds') IS DISTINCT FROM 'number'
        OR NOT COALESCE((voicing_drill ->> 'rounds') ~ '^([1-9]|1[0-9]|20)$', false)
        THEN false
      WHEN voicing_drill ->> 'mode' = 'chords' THEN
        (voicing_drill - ARRAY['mode','rounds']) = '{}'::jsonb
      WHEN voicing_drill ->> 'mode' = 'keys'
        AND jsonb_typeof(voicing_drill -> 'keys') = 'array' THEN
        (voicing_drill - ARRAY['mode','rounds','keys']) = '{}'::jsonb
        AND jsonb_array_length(voicing_drill -> 'keys') BETWEEN 1 AND 12
        -- The array length must equal the number of distinct supported keys present.
        AND jsonb_array_length(voicing_drill -> 'keys') =
          ((voicing_drill -> 'keys') ? 'C')::int + ((voicing_drill -> 'keys') ? 'F')::int +
          ((voicing_drill -> 'keys') ? 'Bb')::int + ((voicing_drill -> 'keys') ? 'Eb')::int +
          ((voicing_drill -> 'keys') ? 'Ab')::int + ((voicing_drill -> 'keys') ? 'Db')::int +
          ((voicing_drill -> 'keys') ? 'Gb')::int + ((voicing_drill -> 'keys') ? 'B')::int +
          ((voicing_drill -> 'keys') ? 'E')::int + ((voicing_drill -> 'keys') ? 'A')::int +
          ((voicing_drill -> 'keys') ? 'D')::int + ((voicing_drill -> 'keys') ? 'G')::int
      ELSE false
    END
  );

COMMENT ON COLUMN public.defense_stages.voicing_drill IS
  'Opt-in full-coverage chord voicing drill. NULL preserves legacy clears; chords shuffles the first phrase chord rows in place; keys shuffles an explicit major-key list while preserving the progression. rounds = 1..20. Use single-source rhythm backing. Roll out compatible clients before assigning configured stages.';

NOTIFY pgrst, 'reload schema';

COMMIT;
