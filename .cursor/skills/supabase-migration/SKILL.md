---
name: supabase-migration
description: >-
  Applies and verifies Supabase SQL migrations against the linked Jazzify
  remote project using Supabase CLI. Use when creating migrations, running
  supabase db push / migration list / migration repair, or resolving migration
  history drift.
---

# Supabase マイグレーション（リモート適用）

正本 SQL は `supabase/migrations/*.sql`。リンク先プロジェクトは `supabase link` 済みの **Jazzify**（`tfjubyqveoivwfmqeoij`、東京）を前提とする。

## 1. エージェントは CLI を使う（MCP に依存しない）

- **Cursor の Supabase MCP**（OAuth）が `Unrecognized client_id` 等で失敗することがある。マイグレーション適用・履歴確認は **Supabase CLI** で行う。
- ローカル Docker なしでも、`supabase login` 済みなら `supabase migration list` / `supabase db push` はリモートへ接続できる（`Initialising login role...` は正常）。

## 2. 基本コマンド

```bash
supabase migration list          # 左=ローカル、右=リモートの適用済みバージョン
supabase db push --dry-run --yes # 適用予定の確認（stdout/stderr 両方に出力される）
supabase db push --yes           # 未適用分をリモートに適用
```

適用後は `supabase migration list` で対象バージョンが **ローカル・リモート両方** に出ることを確認する。

## 3. 履歴ずれ（よくあるエラーと対処）

このリポジトリは過去にリモート直適用・スカッシュ・**同一タイムスタンプの別ファイル**（例: 同じ `20251104090000` が2本）があり、CLI の履歴と `supabase/migrations/` が完全には一致しない。

| 症状 | 意味 | エージェントの対処 |
| :--- | :--- | :--- |
| `Remote migration versions not found in local migrations directory` | リモート履歴に、ローカルに無いバージョンが残っている | CLI が示す `supabase migration repair --status reverted <versions...>` を実行（**履歴テーブルの整理**。既存スキーマは消えない）。その後 `db push` を再試行。 |
| `Found local migration files to be inserted before the last migration` / `duplicate key ... schema_migrations_pkey` | リモートは新しいが、ローカルに「順序が古い扱い」や **重複 version** のファイルが残っている | いきなり `--include-all` で全件流さない。下記 **4** で **今回追加したマイグレーションだけ** を適用する。 |
| `supabase db push --include-all` で古い SQL が再実行されそう | 本番データ破損リスク | 原則禁止。どうしても必要なら dry-run で対象ファイルを全件確認し、ユーザーに明示承認を得る。 |

`migration repair` は **本番スキーマのロールバックではない**。`supabase_migrations.schema_migrations` の記録を CLI と整合させる操作。実行後は `migration list` を必ず見る。

## 4. 新規マイグレーションだけを適用する（推奨手順）

`db push` が重複 version や順序で止まり、**末尾の未適用ファイルだけ**載せたいとき:

1. `supabase db push --include-all --dry-run --yes` の出力を **ファイルに保存**（`2>&1` で stderr も含める）。
2. 出力から `20261204....sql` 等の **適用予定ファイル名**を抽出する。
3. **今回適用したいもの以外**を一時退避（例: `/tmp/jazzify_migration_stash/` へ `mv`。git 履歴は触らない）。
4. `supabase db push --yes` で残したファイルだけ適用する。
5. 退避した SQL を **すべて** `supabase/migrations/` に戻す。
6. `supabase migration list` で新版本がリモートに付いたことを確認する。

新規ファイルは `supabase migration new <name>` で作り、**既存と重ならないタイムスタンプ**にする（同じ14桁 prefix の二重定義を増やさない）。

## 5. 検証（任意）

Dashboard → SQL Editor または RPC 名の存在確認で、マイグレーションの意図（関数・ポリシー・シード）が載ったかを見る。エージェントは **適用を主張する前に** `migration list` の結果を実際に取ること（実行していないコマンドを通したことにしない）。
