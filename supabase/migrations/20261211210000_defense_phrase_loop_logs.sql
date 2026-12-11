-- Phrase defense per-phrase loop count logs (additive only; backward-compatible with legacy clients)
BEGIN;

CREATE TABLE IF NOT EXISTS public.defense_phrase_loop_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  stage_id uuid NOT NULL REFERENCES public.defense_stages (id) ON DELETE CASCADE,
  node_id uuid REFERENCES public.play_map_nodes (id) ON DELETE SET NULL,
  play_record_id uuid REFERENCES public.defense_play_records (id) ON DELETE SET NULL,
  result text NOT NULL CHECK (result IN ('clear', 'gameover')),
  phrase_logs jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.defense_phrase_loop_logs IS
  'Per-phrase loop counts for production phrase defense plays (main run up to clear or game over; excludes endless & weak review).';
COMMENT ON COLUMN public.defense_phrase_loop_logs.phrase_logs IS
  'JSON array of {phrase_id, phrase_index, label, voicing_key, loops, switched} entries.';

CREATE INDEX IF NOT EXISTS idx_defense_phrase_loop_logs_user_created
  ON public.defense_phrase_loop_logs (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_defense_phrase_loop_logs_stage_created
  ON public.defense_phrase_loop_logs (stage_id, created_at DESC);

ALTER TABLE public.defense_phrase_loop_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.defense_phrase_loop_logs FROM anon, authenticated;
GRANT SELECT ON public.defense_phrase_loop_logs TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'defense_phrase_loop_logs'
      AND policyname = 'defense_phrase_loop_logs_select_own'
  ) THEN
    CREATE POLICY defense_phrase_loop_logs_select_own ON public.defense_phrase_loop_logs
      FOR SELECT USING (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'defense_phrase_loop_logs'
      AND policyname = 'defense_phrase_loop_logs_select_admin'
  ) THEN
    CREATE POLICY defense_phrase_loop_logs_select_admin ON public.defense_phrase_loop_logs
      FOR SELECT USING (
        EXISTS (
          SELECT 1
          FROM public.profiles
          WHERE profiles.id = auth.uid()
            AND profiles.is_admin IS TRUE
        )
      );
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_record_defense_phrase_loop_logs(
  p_stage_id uuid,
  p_result text,
  p_phrase_logs jsonb,
  p_node_id uuid DEFAULT NULL,
  p_play_record_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_node_id uuid := NULL;
  v_play_record_id uuid := NULL;
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF p_result IS NULL OR p_result NOT IN ('clear', 'gameover') THEN
    RAISE EXCEPTION 'Invalid result';
  END IF;

  PERFORM 1
  FROM public.defense_stages
  WHERE id = p_stage_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Stage not found';
  END IF;

  IF p_phrase_logs IS NULL
     OR jsonb_typeof(p_phrase_logs) <> 'array'
     OR jsonb_array_length(p_phrase_logs) < 1
     OR jsonb_array_length(p_phrase_logs) > 200
     OR octet_length(p_phrase_logs::text) > 65536 THEN
    RAISE EXCEPTION 'Invalid phrase_logs';
  END IF;

  IF p_node_id IS NOT NULL THEN
    SELECT id INTO v_node_id
    FROM public.play_map_nodes
    WHERE id = p_node_id;
  END IF;

  IF p_play_record_id IS NOT NULL THEN
    SELECT id INTO v_play_record_id
    FROM public.defense_play_records
    WHERE id = p_play_record_id
      AND user_id = v_uid;
  END IF;

  INSERT INTO public.defense_phrase_loop_logs (
    user_id,
    stage_id,
    node_id,
    play_record_id,
    result,
    phrase_logs
  )
  VALUES (
    v_uid,
    p_stage_id,
    v_node_id,
    v_play_record_id,
    p_result,
    p_phrase_logs
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_record_defense_phrase_loop_logs(uuid, text, jsonb, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_record_defense_phrase_loop_logs(uuid, text, jsonb, uuid, uuid) TO authenticated;

COMMIT;
