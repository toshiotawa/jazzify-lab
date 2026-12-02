-- ear_training_stages.osmd_clear_mode: chord_osmd 本番バトルのクリア条件モード
-- NULL / 'hp': 既定（敵HP = ターゲット数 × 100、HP 0 でクリア / 全問正解で譜面2周が目安）
-- 'single_pass': 全フレーズを1周完走してクリア（敵HP表示は1周基準 N × 50、最終フレーズ終了時に生存していればクリア）
BEGIN;

ALTER TABLE public.ear_training_stages
  ADD COLUMN IF NOT EXISTS osmd_clear_mode text DEFAULT NULL;

ALTER TABLE public.ear_training_stages
  DROP CONSTRAINT IF EXISTS ear_training_stages_osmd_clear_mode_check;

ALTER TABLE public.ear_training_stages
  ADD CONSTRAINT ear_training_stages_osmd_clear_mode_check
  CHECK (osmd_clear_mode IS NULL OR osmd_clear_mode IN ('hp', 'single_pass'));

COMMENT ON COLUMN public.ear_training_stages.osmd_clear_mode IS
  'chord_osmd: クリア条件モード（NULL/''hp''=敵HP撃破[ターゲット数×100 / 目安2周]、''single_pass''=全フレーズ1周完走クリア）';

COMMIT;
