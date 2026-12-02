-- ear_training_stages.osmd_hp_passes: chord_osmd 本番の敵HP周回数
-- NULL: 現行どおり 敵HP = ターゲット数 × 100（平均与ダメ50 × 約2周）
-- N (>=1): 敵HP = round(ターゲット数 × 50 × N)。与ダメ 40–60、HP 0 でクリア。
-- 未適用の osmd_clear_mode（single_pass）は使わない。

BEGIN;

ALTER TABLE public.ear_training_stages
  DROP CONSTRAINT IF EXISTS ear_training_stages_osmd_clear_mode_check;

ALTER TABLE public.ear_training_stages
  DROP COLUMN IF EXISTS osmd_clear_mode;

ALTER TABLE public.ear_training_stages
  ADD COLUMN IF NOT EXISTS osmd_hp_passes integer DEFAULT NULL;

ALTER TABLE public.ear_training_stages
  DROP CONSTRAINT IF EXISTS ear_training_stages_osmd_hp_passes_check;

ALTER TABLE public.ear_training_stages
  ADD CONSTRAINT ear_training_stages_osmd_hp_passes_check
  CHECK (osmd_hp_passes IS NULL OR osmd_hp_passes >= 1);

COMMENT ON COLUMN public.ear_training_stages.osmd_hp_passes IS
  'chord_osmd: 敵HPの周回数。NULL=現行（ターゲット数×100 ≒ 2周）。N>=1 のとき敵HP = round(ターゲット数 × 50 × N)。ヒット与ダメ40–60、HP 0でクリア。';

COMMIT;
