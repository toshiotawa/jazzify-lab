-- Training answer duration logs (additive only; backward-compatible with existing rpc_upsert_training_score)
BEGIN;

-- 1) Add nullable jsonb column to training_play_logs
ALTER TABLE public.training_play_logs
  ADD COLUMN IF NOT EXISTS answer_logs jsonb DEFAULT NULL;

COMMENT ON COLUMN public.training_play_logs.answer_logs IS
  'Per-question answer duration logs in ms for production plays (JSON array, nullable for legacy clients).';

-- 2) Allow admins/coaches to read training_play_logs for coaching analysis
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'training_play_logs'
      AND policyname = 'training_play_logs_select_admin'
  ) THEN
    CREATE POLICY training_play_logs_select_admin ON public.training_play_logs
      FOR SELECT USING (
        EXISTS (
          SELECT 1
          FROM public.profiles
          WHERE profiles.id = (SELECT auth.uid())
            AND profiles.is_admin IS TRUE
        )
      );
  END IF;
END;
$$;

-- 3) Additive v2 RPC accepting optional p_answer_logs (legacy rpc_upsert_training_score(uuid, integer) untouched)
CREATE OR REPLACE FUNCTION public.rpc_upsert_training_score_v2(
  p_training_id uuid,
  p_score integer,
  p_answer_logs jsonb DEFAULT NULL
)
RETURNS TABLE (
  best_score integer,
  best_rank text,
  is_new_best boolean
) AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_prev integer;
  v_new integer;
  v_kind text;
  v_rank text;
  v_answer_logs jsonb := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_score IS NULL OR p_score < 0 THEN
    RAISE EXCEPTION 'Invalid score';
  END IF;

  SELECT kind INTO v_kind
  FROM public.trainings
  WHERE id = p_training_id;

  IF v_kind IS NULL THEN
    RAISE EXCEPTION 'Training not found';
  END IF;

  -- Sanitize answer_logs: accept only JSON arrays within 300 entries and 64KB; never block score save
  IF p_answer_logs IS NOT NULL
     AND jsonb_typeof(p_answer_logs) = 'array'
     AND jsonb_array_length(p_answer_logs) <= 300
     AND octet_length(p_answer_logs::text) <= 65536 THEN
    v_answer_logs := p_answer_logs;
  END IF;

  v_rank := public.training_score_to_rank(p_score, v_kind);

  INSERT INTO public.training_play_logs (user_id, training_id, score, rank, played_at, answer_logs)
  VALUES (v_uid, p_training_id, p_score, v_rank, now(), v_answer_logs);

  SELECT ts.best_score INTO v_prev
  FROM public.training_scores ts
  WHERE ts.user_id = v_uid AND ts.training_id = p_training_id;

  v_new := GREATEST(COALESCE(v_prev, 0), p_score);

  INSERT INTO public.training_scores (user_id, training_id, best_score, best_rank, achieved_at, play_count, updated_at)
  VALUES (v_uid, p_training_id, v_new, public.training_score_to_rank(v_new, v_kind), now(), 1, now())
  ON CONFLICT (user_id, training_id) DO UPDATE SET
    play_count = public.training_scores.play_count + 1,
    updated_at = now(),
    best_score = v_new,
    best_rank = public.training_score_to_rank(v_new, v_kind),
    achieved_at = CASE
      WHEN v_new > public.training_scores.best_score THEN now()
      ELSE public.training_scores.achieved_at
    END;

  best_score := v_new;
  best_rank := public.training_score_to_rank(v_new, v_kind);
  is_new_best := (v_new = p_score AND p_score > COALESCE(v_prev, -1));

  RETURN NEXT;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog;

REVOKE ALL ON FUNCTION public.rpc_upsert_training_score_v2(uuid, integer, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_upsert_training_score_v2(uuid, integer, jsonb) TO authenticated;

COMMIT;
