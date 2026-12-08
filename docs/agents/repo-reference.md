# Jazzify Repository Reference

Detail reference for `AGENTS.md` / `GEMINI.md`.

## 1. リポジトリ構成

Web アプリ、iOS ネイティブアプリ、Supabase、Netlify Functions、英語ブログ、動画生成ツールが同一リポジトリに同居している。

| パス | 役割 | 主な技術 |
| :--- | :--- | :--- |
| `src/` | Web アプリ本体（メイン） | React 18, TypeScript, Vite, Tailwind CSS, Zustand, Phaser 4, OSMD, Tone.js, ONNX Runtime Web (PESTO), PitchPlease |
| `src/components/` | 機能別 UI（`fantasy`, `survival`, `earTraining`, `defense`, `balloonRush`, `training`, `lesson`, `videoLesson`, `diary`, `mission`, `ranking`, `subscription`, `admin`, `landing` 等） | React / Tailwind |
| `src/game/` | ゲームシミュレーション・ルール（`defense`, `earTraining`, `training`） | Pure TypeScript |
| `src/stores/` | 共有状態ストア（`authStore`, `gameStore`, `enemyStore`, `userStatsStore` 等） | Zustand / Immer |
| `src/platform/` | Supabase / R2 データアクセス層（`supabase*.ts`, `r2Storage.ts`） | Supabase JS / S3 |
| `ios/` | iOS ネイティブアプリ（`Jazzify/`, `JazzifyTests/`, `JazzifyPestoTests/`, `project.yml`） | Swift 5.9, SwiftUI (iOS 16+), XcodeGen, Supabase Swift, ONNX Runtime |
| `supabase/` | DB マイグレーション（`migrations/`）と Edge Functions（`functions/`） | PostgreSQL, Deno |
| `netlify/functions/` | 決済・Webhook・Geo 判定・メルマガ Cron 等 | Netlify Functions (Stripe / Lemon Squeezy / Resend) |
| `en-blog/` | 英語ブログ（npm workspace: `@jazzify/en-blog`） | Astro 7 |
| `Jazz_Licks/` | Lick DNA 動画生成パイプライン | Python 3, Puppeteer, ffmpeg |
| `growth/`, `jazzify-ga-report/`, `scripts/analytics/` | 週次会員・グロース分析・GA4 CLI・SQL パック | Node.js, GA4 Data API, SQL |
| `scripts/` | R2 アップロード、MusicXML 加工、メインクエスト生成、PESTO モデル生成/評価 | Node.js (`.mjs`), Python |
| `docs/` | 技術メモ、PESTO/ピッチ検出計測レポート、物語スタイルガイド（`STYLE.md`） | Markdown |

---

## 2. 主要コマンド

Node.js は `>=22.12.0`（`.node-version` 参照）。

### Web（ルート）

- 開発サーバー: `npm run dev`
- 型チェック: `npm run type-check`（`tsc --noEmit`）
- Lint: `npm run lint`（`--max-warnings 0`）
- 未使用 export 検出: `npx ts-prune`
- テスト（Vitest）: `npm test`（`vitest run`。`supabase/functions/**` は Deno 向けのため除外、逐次実行）
- ビルド: `npm run build`（アプリ + `en-blog`）、単体は `npm run build:app` / `npm run build:blog`
- 英語ブログチェック: `npm run check:blog`

### PESTO / 音声認識評価

- Web マルチ楽器評価: `npm run test:pesto-evaluation`
- PESTO モデル生成テスト: `python3 -m unittest discover -s scripts/pesto -p 'test_materialize_pesto_model.py' -v`

### iOS

- 詳細は `docs/agents/ios.md` および `ios/PERFORMANCE_NOTES.md` を参照。

---

## 3. リポジトリ固有の注意点

- **Web ↔ iOS パリティ**: クリア条件・ゲームルール・無料枠・チュートリアル仕様などを変更する際は、Web (`src/`) と iOS (`ios/Jazzify/`) の両方に影響がないか確認する。
- **課金と権限の正本**:
  - 決済は地域・PF で分岐（日本 Web: Stripe、海外 Web: Lemon Squeezy、iOS: StoreKit / Apple IAP）。
  - 利用可否の正本は `subscriptions.entitlement_state`（`profiles.rank` や `subscriptions.status` は補助）。
- **iOS Xcode / SPM**: `ios/Package.resolved` が正本。`xcodebuild` 後に xcodeproj 内の `Package.resolved` が消えても削除をコミットせず、`ios/ensure-package-resolved.sh` で復元する。`ios/project.yml` と `ios/Jazzify.xcodeproj/project.pbxproj` の同期に注意。
- **探索パフォーマンス（検索スコープ）**: `public/`, `assets-src/`, `scripts/data/`, `dist/`, `node_modules/`, `音源作成/` には大容量ファイルや生成物があるため除外し、`src/`, `ios/Jazzify/`, `netlify/`, `supabase/`, `scripts/` 等に対象を絞る。
- **生成物と秘密情報**: `public/ort/` と `public/vendor/` は `postinstall` 生成（gitignore 対象）。`.env`, `.env.r2`, `/env.r2`, `ios/Secrets.xcconfig` 等の秘密ファイルは絶対にコミット・出力しない。
- **Supabase Edge Functions**: `supabase/functions/` は Deno 環境。Node/Vitest 用の設定や依存と混同しない。
- **耳コピバトル（コードヴォイシング）の譜面調号**: Supabase の `ear_training_stages.key_fifths`（デフォルト）と、フレーズ単位の `ear_training_phrases.key_fifths`（NULL のときステージ継承）。MusicXML の `<fifths>` と同じ -7〜7。

---

## 4. ワークスペーススキル

定型業務の手順は `.agents/skills/` に定義されている（`bump-app-version`, `main-quest-authoring`, `weekly-members-report`, `growth-weekly-loop`, `lick-dna-video`, `supabase-migration`）。該当タスク着手前に対応する `SKILL.md` を読むこと。Cursor 併用環境のため、新規追加・更新とも `.agents/skills/` と `.cursor/skills/` を同期する。
