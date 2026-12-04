# Jazzify Repository Guide (Antigravity / Gemini)

コーディング規約・ゲームパフォーマンス要件・検証および報告フォーマットはルートの [AGENTS.md](./AGENTS.md) を正本とする（両方とも自動ロードされるため、本ファイルには重複記載しない）。
本ファイルでは、リポジトリ構成・コマンド・ドメイン固有の注意点・Antigravity スキルをまとめる。

---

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

- ビルド検証:
  `xcodebuild -project ios/Jazzify.xcodeproj -scheme Jazzify -configuration Debug -destination 'generic/platform=iOS' build`
- PESTO ネイティブテスト: 専用スキーム `JazzifyPesto` / `JazzifyPestoTests` を使用。詳細と回帰チェックは [ios/PERFORMANCE_NOTES.md](./ios/PERFORMANCE_NOTES.md) を参照。

---

## 3. リポジトリ固有の注意点

- **Web ↔ iOS パリティ**: クリア条件・ゲームルール・無料枠・チュートリアル仕様などを変更する際は、Web (`src/`) と iOS (`ios/Jazzify/`) の両方に影響がないか確認する。
- **課金と権限の正本**:
  - 決済は地域・PF で分岐（日本 Web: Stripe、海外 Web: Lemon Squeezy、iOS: StoreKit / Apple IAP）。
  - 利用可否の正本は `subscriptions.entitlement_state`（`profiles.rank` や `subscriptions.status` は補助）。
- **iOS Xcode / SPM**:
  - SPM ピンの正本は `ios/Package.resolved`。`xcodebuild` 後に xcodeproj 内の `Package.resolved` が消えても削除をコミットせず、`ios/ensure-package-resolved.sh` で復元する。
  - `ios/project.yml` と `ios/Jazzify.xcodeproj/project.pbxproj` の同期（バージョンやリソース追加など）に注意する。
- **探索パフォーマンス（検索スコープ）**:
  - `public/`, `assets-src/`, `scripts/data/`, `dist/`, `node_modules/`, `音源作成/` には大容量ファイルや多数の生成物がある。コード検索は `src/`, `ios/Jazzify/`, `netlify/`, `supabase/`, `scripts/` 等に対象を絞って行う。
- **生成物と秘密情報**:
  - `public/ort/` と `public/vendor/` は `postinstall` で生成される（gitignore 対象）。
  - `.env`, `.env.r2`, `/env.r2`, `ios/Secrets.xcconfig` などの秘密ファイルは絶対にコミット・出力しない。
- **Supabase Edge Functions**:
  - `supabase/functions/` は Deno 環境。Node/Vitest 用の設定や依存と混同しない。
- **Supabase マイグレーション（リモート適用）**:
  - 手順・履歴ずれ・MCP 不可時の CLI 運用は [AGENTS.md §12](./AGENTS.md#12-supabase-マイグレーションリモート適用) を正本とする。

---

## 4. Antigravity ワークスペーススキル（`.agents/skills/`）

定型業務の手順は `.agents/skills/` に定義されている。該当タスクの依頼時は必ず対応する `SKILL.md` を読んでから着手すること。

- `bump-app-version`: iOS `MARKETING_VERSION` のパッチ上げ（`ios/project.yml` + `project.pbxproj`）
- `main-quest-authoring`: メインクエストの章・クエスト追加（MusicXML/MP3/Voice4/R2/Supabase migration）
- `weekly-members-report`: 週次会員・導線レビュー（Supabase SQL + GA4）
- `growth-weekly-loop`: 週次 Growth / MRR 改善ループ
- `lick-dna-video`: `Jazz_Licks/` を使った Lick DNA 動画生成・納品

> Cursor 併用環境のため `.cursor/skills/` にも同等スキルが存在する。スキル手順を更新した場合は、必要に応じて `.agents/skills/` と `.cursor/skills/` の同期を確認する。
