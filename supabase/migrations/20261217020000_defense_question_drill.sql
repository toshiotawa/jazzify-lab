BEGIN;

ALTER TABLE public.defense_stages
  ADD COLUMN question_drill jsonb,
  ADD COLUMN answer_layout text,
  ADD CONSTRAINT defense_stages_question_drill_check CHECK (
    CASE
      WHEN question_drill IS NULL THEN true
      WHEN voicing_drill IS NOT NULL
        OR play_style IS DISTINCT FROM 'chord_voicing'
        OR attack_trigger IS DISTINCT FROM 'measure'
        OR audio_registration_mode IS DISTINCT FROM 'single_source'
        OR audio_url IS NULL OR btrim(audio_url) = ''
        OR melody_audio_url IS NOT NULL
        OR call_response_bars IS NOT NULL OR call_response_response_bars IS NOT NULL
        THEN false
      WHEN jsonb_typeof(question_drill) IS DISTINCT FROM 'object'
        OR jsonb_typeof(question_drill -> 'target_kos') IS DISTINCT FROM 'number'
        THEN false
      WHEN NOT ((question_drill ->> 'target_kos')::numeric BETWEEN 1 AND 100)
        OR trunc((question_drill ->> 'target_kos')::numeric) <> (question_drill ->> 'target_kos')::numeric
        THEN false
      WHEN (question_drill ? 'sample_size') AND
        jsonb_typeof(question_drill -> 'sample_size') IS DISTINCT FROM 'number'
        THEN false
      WHEN (question_drill ? 'sample_size') AND (
        NOT ((question_drill ->> 'sample_size')::numeric BETWEEN 1 AND 256)
        OR trunc((question_drill ->> 'sample_size')::numeric) <> (question_drill ->> 'sample_size')::numeric
      ) THEN false
      WHEN question_drill ->> 'mode' = 'authored' THEN
        (question_drill - ARRAY['mode', 'target_kos', 'sample_size']) = '{}'::jsonb
      WHEN question_drill ->> 'mode' = 'tension'
        AND jsonb_typeof(question_drill -> 'roots') = 'array'
        AND jsonb_typeof(question_drill -> 'degrees') = 'array'
        THEN
          (question_drill - ARRAY['mode', 'target_kos', 'sample_size', 'roots', 'degrees']) = '{}'::jsonb
          AND jsonb_array_length(question_drill -> 'roots') BETWEEN 1 AND 21
          AND jsonb_array_length(question_drill -> 'degrees') BETWEEN 1 AND 7
          -- Equality to the allowed-member counts rejects both duplicates and non-string members.
          AND jsonb_array_length(question_drill -> 'roots') =
            ((question_drill -> 'roots') ? 'C')::int + ((question_drill -> 'roots') ? 'Cb')::int + ((question_drill -> 'roots') ? 'C#')::int +
            ((question_drill -> 'roots') ? 'D')::int + ((question_drill -> 'roots') ? 'Db')::int + ((question_drill -> 'roots') ? 'D#')::int +
            ((question_drill -> 'roots') ? 'E')::int + ((question_drill -> 'roots') ? 'Eb')::int + ((question_drill -> 'roots') ? 'E#')::int +
            ((question_drill -> 'roots') ? 'F')::int + ((question_drill -> 'roots') ? 'Fb')::int + ((question_drill -> 'roots') ? 'F#')::int +
            ((question_drill -> 'roots') ? 'G')::int + ((question_drill -> 'roots') ? 'Gb')::int + ((question_drill -> 'roots') ? 'G#')::int +
            ((question_drill -> 'roots') ? 'A')::int + ((question_drill -> 'roots') ? 'Ab')::int + ((question_drill -> 'roots') ? 'A#')::int +
            ((question_drill -> 'roots') ? 'B')::int + ((question_drill -> 'roots') ? 'Bb')::int + ((question_drill -> 'roots') ? 'B#')::int
          AND jsonb_array_length(question_drill -> 'degrees') =
            ((question_drill -> 'degrees') ? 'b9')::int + ((question_drill -> 'degrees') ? '9')::int +
            ((question_drill -> 'degrees') ? '#9')::int + ((question_drill -> 'degrees') ? '11')::int +
            ((question_drill -> 'degrees') ? '#11')::int + ((question_drill -> 'degrees') ? 'b13')::int +
            ((question_drill -> 'degrees') ? '13')::int
          AND ((question_drill ->> 'sample_size') IS NULL OR (question_drill ->> 'sample_size')::numeric <=
            jsonb_array_length(question_drill -> 'roots') * jsonb_array_length(question_drill -> 'degrees'))
      ELSE false
    END
  ),
  ADD CONSTRAINT defense_stages_answer_layout_check CHECK (
    answer_layout IS NULL
    OR (
      answer_layout IN ('horizontal_ordered', 'horizontal_unordered')
      AND play_style IS NOT DISTINCT FROM 'chord_voicing'
      AND attack_trigger IS NOT DISTINCT FROM 'measure'
      AND audio_registration_mode IS NOT DISTINCT FROM 'single_source'
      AND audio_url IS NOT NULL AND btrim(audio_url) <> ''
      AND melody_audio_url IS NULL
      AND call_response_bars IS NULL AND call_response_response_bars IS NULL
      AND (question_drill ->> 'mode') IS DISTINCT FROM 'tension'
    )
  );

COMMENT ON COLUMN public.defense_stages.question_drill IS
  'Opt-in random question drill with a battle KO target. A tension drill generates root × degree pairs; an authored drill uses the first phrase chord rows. Optional sample_size selects a subset. NULL preserves legacy behavior. Requires compatible clients before activation.';
COMMENT ON COLUMN public.defense_stages.answer_layout IS
  'Opt-in horizontal answer notes in chord voicing (ordered or unordered, one attack after a completed chord row). NULL preserves existing display and judgment. Not compatible with tension prompts.';

NOTIFY pgrst, 'reload schema';

COMMIT;
