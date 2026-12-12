# advance_coaching_review_item 冪等性・rank_not_met 記録の実 PostgreSQL 検証

2026-12-12 再検証レポートの DB 指摘（候補 1 件の重複進行・同時通知・復習の rank_not_met 記録）を
実 PostgreSQL 17 で確かめるためのスクリプト。Supabase の auth / storage / 周辺テーブルは `0*_stubs.sql` の簡易スタブ。

1. 空の PostgreSQL 17 に `00_stubs.sql`〜`03_stubs.sql` を適用
2. `supabase/migrations` の 20261204130000 以降のコーチング系マイグレーション
   （app_release / billing / training_answer_logs / defense_phrase_loop_logs / revoke_anon_execute を除く）を
   ファイルごとに `psql -1 -v ON_ERROR_STOP=1 -f` で順に適用（最後が 20261212120000）
3. `bash test_review_idempotency.sh`（DB=接続先 DB 名。既定 postgres、ポート 55432、ソケット /tmp）

`baseline.sh` は 20261212120000 を適用しない DB（origin/master 相当、DB 名 baseline）で旧挙動を再現する。
本番 DB には接続しない。
