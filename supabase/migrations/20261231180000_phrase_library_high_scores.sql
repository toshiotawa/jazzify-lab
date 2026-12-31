-- Personal phrase-library high scores from 120 BPM ranking challenges.
BEGIN;

CREATE TABLE IF NOT EXISTS public.phrase_library_high_scores (
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  phrase_id text NOT NULL,
  correct integer NOT NULL CHECK (correct >= 0),
  judged integer NOT NULL CHECK (judged > 0),
  percent integer NOT NULL CHECK (percent >= 0 AND percent <= 100),
  rank text NOT NULL CHECK (rank IN ('S', 'A', 'B', 'C', 'D', 'E')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, phrase_id),
  CHECK (correct <= judged),
  CHECK (
    phrase_id IN ('01', '02')
    OR phrase_id ~ '^(?:0[1-9]|1[0-2]|1[4-9]|20)-[a-z0-9-]+-(?:p(?:0[1-9]|[1-9][0-9])|all)$'
  )
);

ALTER TABLE public.phrase_library_high_scores ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.phrase_library_high_scores FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.phrase_library_high_scores TO authenticated;

DROP POLICY IF EXISTS phrase_library_high_scores_select_own ON public.phrase_library_high_scores;
CREATE POLICY phrase_library_high_scores_select_own
  ON public.phrase_library_high_scores
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS phrase_library_high_scores_insert_own ON public.phrase_library_high_scores;
CREATE POLICY phrase_library_high_scores_insert_own
  ON public.phrase_library_high_scores
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS phrase_library_high_scores_update_own ON public.phrase_library_high_scores;
CREATE POLICY phrase_library_high_scores_update_own
  ON public.phrase_library_high_scores
  FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE OR REPLACE FUNCTION public.phrase_library_score_rank(p_percent integer)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_percent >= 100 THEN 'S'
    WHEN p_percent >= 80 THEN 'A'
    WHEN p_percent >= 60 THEN 'B'
    WHEN p_percent >= 40 THEN 'C'
    WHEN p_percent >= 20 THEN 'D'
    ELSE 'E'
  END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_upsert_phrase_library_high_score(
  p_phrase_id text,
  p_correct integer,
  p_judged integer
)
RETURNS TABLE (
  best_correct integer,
  best_rank text
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_percent integer;
  v_rank text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_phrase_id IS NULL OR p_correct IS NULL OR p_judged IS NULL
     OR p_judged <= 0 OR p_correct < 0 OR p_correct > p_judged THEN
    RAISE EXCEPTION 'Invalid score';
  END IF;

  v_percent := ROUND(100.0 * p_correct / p_judged);
  v_rank := public.phrase_library_score_rank(v_percent);

  INSERT INTO public.phrase_library_high_scores (
    user_id, phrase_id, correct, judged, percent, rank, updated_at
  ) VALUES (
    v_uid, p_phrase_id, p_correct, p_judged, v_percent, v_rank, now()
  )
  ON CONFLICT (user_id, phrase_id) DO UPDATE SET
    correct = EXCLUDED.correct,
    judged = EXCLUDED.judged,
    percent = EXCLUDED.percent,
    rank = EXCLUDED.rank,
    updated_at = now()
  WHERE EXCLUDED.correct > public.phrase_library_high_scores.correct
     OR (
       EXCLUDED.correct = public.phrase_library_high_scores.correct
       AND EXCLUDED.percent > public.phrase_library_high_scores.percent
     );

  RETURN QUERY
  SELECT s.correct, s.rank
  FROM public.phrase_library_high_scores s
  WHERE s.user_id = v_uid AND s.phrase_id = p_phrase_id;
END;
$$;

REVOKE ALL ON FUNCTION public.phrase_library_score_rank(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.phrase_library_score_rank(integer) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_upsert_phrase_library_high_score(text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_upsert_phrase_library_high_score(text, integer, integer) TO authenticated;

COMMIT;
