-- Unify lesson + map phrase defense: stage clears star/endless, lesson play records, 5-tier data migration.
BEGIN;

ALTER TABLE public.defense_stage_clears
  ADD COLUMN IF NOT EXISTS best_star_rank smallint DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS best_endless_enemies_defeated integer DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS endless_achieved_at timestamptz DEFAULT NULL;

ALTER TABLE public.defense_stage_clears
  DROP CONSTRAINT IF EXISTS defense_stage_clears_best_star_rank_check;

ALTER TABLE public.defense_stage_clears
  ADD CONSTRAINT defense_stage_clears_best_star_rank_check CHECK (
    best_star_rank IS NULL OR (best_star_rank >= 1 AND best_star_rank <= 3)
  );

ALTER TABLE public.defense_stage_clears
  DROP CONSTRAINT IF EXISTS defense_stage_clears_best_endless_check;

ALTER TABLE public.defense_stage_clears
  ADD CONSTRAINT defense_stage_clears_best_endless_check CHECK (
    best_endless_enemies_defeated IS NULL OR best_endless_enemies_defeated >= 0
  );

COMMENT ON COLUMN public.defense_stage_clears.best_star_rank IS
  'Phrase defense clear star rank 1-3 (max HP / 50-99% / 1-49%).';
COMMENT ON COLUMN public.defense_stage_clears.best_endless_enemies_defeated IS
  'Best total enemies defeated in one play including endless mode after clear.';
COMMENT ON COLUMN public.defense_stage_clears.endless_achieved_at IS
  'When best_endless_enemies_defeated was last improved.';

ALTER TABLE public.defense_play_records
  ALTER COLUMN node_id DROP NOT NULL;

CREATE INDEX IF NOT EXISTS idx_defense_play_records_stage_endless
  ON public.defense_play_records (stage_id, enemies_defeated DESC, updated_at ASC)
  WHERE node_id IS NULL AND entered_endless = true;

CREATE OR REPLACE FUNCTION public.rpc_record_defense_stage_clear_v2(
  p_stage_id uuid,
  p_star_rank smallint,
  p_survive_sec integer,
  p_enemies_defeated integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_first_clear boolean;
  v_record_id uuid;
  v_safe_survive_int integer := GREATEST(0, COALESCE(p_survive_sec, 0));
  v_safe_survive_small smallint := LEAST(32767, GREATEST(0, COALESCE(p_survive_sec, 0)))::smallint;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('error', 'not_authenticated');
  END IF;
  IF p_star_rank IS NULL OR p_star_rank < 1 OR p_star_rank > 3 THEN
    RETURN jsonb_build_object('error', 'invalid_star_rank');
  END IF;
  IF p_enemies_defeated IS NULL OR p_enemies_defeated < 0 THEN
    RETURN jsonb_build_object('error', 'invalid_enemies_defeated');
  END IF;

  PERFORM 1 FROM public.defense_stages WHERE id = p_stage_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'stage_not_found');
  END IF;

  PERFORM 1
  FROM public.defense_stage_clears
  WHERE user_id = v_uid AND stage_id = p_stage_id;

  v_is_first_clear := NOT FOUND;

  INSERT INTO public.defense_stage_clears (
    user_id,
    stage_id,
    best_survive_sec,
    best_enemies_defeated,
    best_star_rank,
    clear_count,
    cleared_at
  ) VALUES (
    v_uid,
    p_stage_id,
    v_safe_survive_small,
    p_enemies_defeated,
    p_star_rank,
    1,
    now()
  )
  ON CONFLICT (user_id, stage_id) DO UPDATE SET
    best_survive_sec = GREATEST(
      COALESCE(defense_stage_clears.best_survive_sec, 0),
      COALESCE(EXCLUDED.best_survive_sec, 0)
    ),
    best_enemies_defeated = GREATEST(
      COALESCE(defense_stage_clears.best_enemies_defeated, 0),
      COALESCE(EXCLUDED.best_enemies_defeated, 0)
    ),
    best_star_rank = GREATEST(
      COALESCE(defense_stage_clears.best_star_rank, 0),
      EXCLUDED.best_star_rank
    ),
    clear_count = defense_stage_clears.clear_count + 1,
    cleared_at = now();

  INSERT INTO public.defense_play_records (
    user_id, node_id, stage_id, star_rank, entered_endless, enemies_defeated, survive_sec
  ) VALUES (
    v_uid, NULL, p_stage_id, p_star_rank, false, p_enemies_defeated, v_safe_survive_int
  )
  RETURNING id INTO v_record_id;

  RETURN jsonb_build_object(
    'is_first_clear', v_is_first_clear,
    'record_id', v_record_id,
    'stage_id', p_stage_id
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_record_defense_stage_clear_v2(uuid, smallint, integer, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.rpc_finalize_defense_endless_record(
  p_record_id uuid,
  p_enemies_defeated integer,
  p_survive_sec integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.defense_play_records%ROWTYPE;
  v_prev_best integer;
  v_final_enemies integer;
  v_improved boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('error', 'not_authenticated');
  END IF;
  IF p_enemies_defeated IS NULL OR p_enemies_defeated < 0 THEN
    RETURN jsonb_build_object('error', 'invalid_enemies_defeated');
  END IF;

  SELECT * INTO v_row
  FROM public.defense_play_records
  WHERE id = p_record_id AND user_id = v_uid;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'record_not_found');
  END IF;

  v_final_enemies := GREATEST(v_row.enemies_defeated, p_enemies_defeated);

  UPDATE public.defense_play_records
  SET
    entered_endless = true,
    enemies_defeated = v_final_enemies,
    survive_sec = GREATEST(
      defense_play_records.survive_sec,
      COALESCE(p_survive_sec, defense_play_records.survive_sec)
    )
  WHERE id = p_record_id AND user_id = v_uid;

  IF v_row.node_id IS NOT NULL THEN
    SELECT best_endless_enemies_defeated INTO v_prev_best
    FROM public.play_map_node_clears
    WHERE user_id = v_uid AND node_id = v_row.node_id;

    IF v_final_enemies > COALESCE(v_prev_best, 0) THEN
      v_improved := true;
      UPDATE public.play_map_node_clears
      SET
        best_endless_enemies_defeated = v_final_enemies,
        endless_achieved_at = now(),
        cleared_at = now()
      WHERE user_id = v_uid AND node_id = v_row.node_id;
    END IF;

    RETURN jsonb_build_object(
      'record_id', p_record_id,
      'node_id', v_row.node_id,
      'improved_endless_best', v_improved,
      'enemies_defeated', v_final_enemies
    );
  END IF;

  SELECT best_endless_enemies_defeated INTO v_prev_best
  FROM public.defense_stage_clears
  WHERE user_id = v_uid AND stage_id = v_row.stage_id;

  IF v_final_enemies > COALESCE(v_prev_best, 0) THEN
    v_improved := true;
    UPDATE public.defense_stage_clears
    SET
      best_enemies_defeated = GREATEST(
        COALESCE(defense_stage_clears.best_enemies_defeated, 0),
        v_final_enemies
      ),
      best_endless_enemies_defeated = v_final_enemies,
      endless_achieved_at = now(),
      cleared_at = now()
    WHERE user_id = v_uid AND stage_id = v_row.stage_id;
  END IF;

  RETURN jsonb_build_object(
    'record_id', p_record_id,
    'stage_id', v_row.stage_id,
    'improved_endless_best', v_improved,
    'enemies_defeated', v_final_enemies
  );
END;
$$;

-- Legacy difficulty_level 1..15 → unified 5-tier (1..5)
UPDATE public.defense_stages
SET
  difficulty_level = CASE
    WHEN difficulty_level <= 3 THEN 1
    WHEN difficulty_level <= 6 THEN 2
    WHEN difficulty_level <= 9 THEN 3
    WHEN difficulty_level <= 12 THEN 4
    ELSE 5
  END,
  updated_at = now()
WHERE difficulty_level > 5;

-- Per-stage call_response_laps (clear laps); survive_seconds unchanged.
UPDATE public.defense_stages
SET call_response_laps = 2, updated_at = now()
WHERE slug IN (
  'defense-dev-survival-phrases-1-4',
  'defense-dev-grand-staff'
);

UPDATE public.defense_stages
SET call_response_laps = 1, updated_at = now()
WHERE call_response_laps IS NULL;

COMMENT ON COLUMN public.defense_stages.call_response_laps IS
  'Performance clear lap count (all defense stages). Minimum note rule applied client-side.';

COMMIT;