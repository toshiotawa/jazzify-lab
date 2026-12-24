BEGIN;

-- 1625 L1 コードトーンを確認 (4d680610-bbd6-5d55-a351-bcc3116db00f)
-- - キーC固定・進行順固定 (CM7 -> A7 -> Dm7 -> G7) の 20 周でクリアできるよう voicing_drill を設定
-- - required_completion_count を 999 -> 1 に戻し、敵速度低下・異常撃破目標を解消
-- - voicing_min_lowest_note を C3 -> C4 に変更し、登録済み音域 (C4..G5) のままト音記号に表示
UPDATE public.defense_stages
SET
  voicing_drill = '{"mode":"keys","keys":["C"],"rounds":20}'::jsonb,
  required_completion_count = 1,
  voicing_min_lowest_note = 'C4',
  updated_at = now()
WHERE id = '4d680610-bbd6-5d55-a351-bcc3116db00f';

UPDATE public.defense_phrases
SET
  required_completion_count = 1
WHERE stage_id = '4d680610-bbd6-5d55-a351-bcc3116db00f'
  AND required_completion_count = 999;

COMMIT;
