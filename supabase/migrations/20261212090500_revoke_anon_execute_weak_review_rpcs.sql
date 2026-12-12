-- Explicitly revoke default Supabase anon EXECUTE grants on PR4/PR5 weak-review RPCs
BEGIN;

REVOKE EXECUTE ON FUNCTION public.rpc_upsert_training_score_v2(uuid, integer, jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION public.rpc_record_defense_phrase_loop_logs(uuid, text, jsonb, uuid, uuid) FROM anon;

COMMIT;
