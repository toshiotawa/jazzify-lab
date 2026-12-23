# マーケティング計測（最小構成）

Looker Studio / BigQuery / GCP / GA4日次自動取込は使わない。次の3つだけで週次レビューする。

| 役割 | ツール |
|---|---|
| Web LP・流入元 | **GA4**（管理画面 or ローカル CLI `jazzify-ga-report`） |
| 登録後ファネル（正本） | **Supabase**（`user_milestones` / 進捗 / 課金 + SQL） |
| iOS ダウンロード数 | **App Store Connect Analytics** |

エージェントに同じ調査を再実行させるときは `.cursor/skills/weekly-members-report/SKILL.md`。

---

## 0. 週次会員・導線レビュー（定型）

「ここ1週間の新規会員・有料・メインクエスト/課題クリア・端末・地域・MIDI・導線」をまとめて見るときの手順。

### 手順

1. **Supabase SQL**（1 SELECT ずつ）  
   - [`scripts/analytics/weekly_members_overview.sql`](../scripts/analytics/weekly_members_overview.sql) … 会員・有料・端末・地域・UTM・マイルストーン  
   - [`scripts/analytics/weekly_main_quest_assignments.sql`](../scripts/analytics/weekly_main_quest_assignments.sql) … 無料枠(block1)クリア・ペイウォール・MIDI  
   - 既存: [`weekly_funnel.sql`](../scripts/analytics/weekly_funnel.sql) など（UTM別マイルストーン）
2. **GA4 CLI**

```bash
cd jazzify-ga-report
npm run ga:week
```

3. **解釈の決めごと**  
   - 新規 = `auth.users.created_at`  
   - 有料の正本 = `subscriptions.status`（`profiles.rank` は参考）  
   - 無料メインクエスト = `block_number <= 1` のみ（`mainQuestFreeTier.ts`）。block 2+ は有料  
   - 無料枠クリア = block 1 内いずれか1課題完了 → 次はペイウォール到達率  
   - 課題クリア = `lesson_songs` 単位の `is_completed`  
   - MIDI / 開始ログは iOS で欠けることがある → 「不明」と明記
4. **成果物** … キャンバス（表・グラフ）+ 短い日本語サマリー

索引: [`scripts/analytics/README.md`](../scripts/analytics/README.md)

---

## 1. GA4（Web 入口）

### 必要な環境変数

- フロント: `VITE_GA_MEASUREMENT_ID`（Netlify / `.env`）
- Functions: `GA4_MEASUREMENT_ID`, `GA4_MP_API_SECRET`（購入イベントのサーバー送信・iOSプロキシ用）
- Meta Pixel（任意・未設定時は完全に無効）:
  - フロント: `VITE_META_PIXEL_ID`
  - Functions / Supabase Edge Secrets: `META_PIXEL_ID`, `META_CAPI_ACCESS_TOKEN`
- ローカル CLI: `jazzify-ga-report/.env` の `GA_PROPERTY_ID`（Jazzify・数字のプロパティ ID）
- 任意: 同 `.env` の `GA_PROPERTY_ID_JAZZPIANODAYS`（jazzpianodays.com 本体。英語サブドメインではない）

### Meta 標準イベント（広告最適化）

| Meta イベント | 発火タイミング | ブラウザ | サーバー (CAPI) |
|---|---|---|---|
| `CompleteRegistration` | プロフィール作成成功（GA4 `sign_up` と同タイミング） | Pixel | — |
| `StartTrial` | 無料トライアル開始 | Pixel（Checkout 戻り） | Stripe / Lemon / Apple webhook |
| `Subscribe` | 初回の有料課金確定 | Pixel（Checkout 戻り） | Stripe / Lemon / Apple webhook |

ブラウザとサーバーは同じ `event_id`（`complete_registration_${userId}` / `start_trial_${userId}` / `subscribe_${userId}`）で重複排除する。

DB: `profiles.ga_session_id` / `meta_fbp` / `meta_fbc`（マイグレーション `20261223010000_ad_measurement_identifiers.sql`）。本番適用は別作業。

### 週次で見る場所

**A. CLI（推奨・再現可能）** — 週次会員レビューは **Jazzify のみ**

```bash
cd jazzify-ga-report
npm run ga:week         # 直近7日の日次・端末・国・イベント・流入・sign_up帰属
npm run ga:daily
npm run ga:acquisition  # 直近30日
npm run ga:events
```

Jazz Piano Days を単独で見るとき（週次には含めない）:

```bash
npm run ga:jpd:week
npm run ga:jpd:daily
```

**B. GA4 管理画面** → **レポート** → **エンゲージメント** → **イベント**

主要イベント:

- `page_view`（LP）
- `sign_up_click` / `sign_up`
- `tutorial_begin` / `tutorial_complete`
- `begin_checkout`
- 埋め込みコードラン: `code_run_demo_play` / `code_run_demo_clear`（任意で `code_run_demo_timeout` / `code_run_demo_cta_click`）

#### 埋め込みコードランのキーイベント

iframe デモ（`/embed/code-run?id=demo_*`）は次を送る。`tutorial_complete` とは別イベントにし、初回体験 CV を混ぜない。

| イベント | タイミング | 主なパラメータ |
|---|---|---|
| `code_run_demo_play` | スタート成功（ステージ取得後） | `demo_id`, `demo_lp_locale`, `demo_difficulty`, `embed_from?`, `lp_hostname`, `lp_path` |
| `code_run_demo_clear` | ゴール到達 | 同上 |
| `code_run_demo_timeout` | 120秒切れ | 同上 |
| `code_run_demo_cta_click` | 終了後 CTA | 同上 + `outcome`, `cta_target`（`lp` / `signup`） |

LP（`jazzify.jp` / `en.jazzify.jp`）の Modes セクションにも同じ iframe を置いている。LP 上のサムネイルをクリックして iframe を読み込んだ時点で `lp_chord_run_demo_open`（`demo_id`, `embed_from`）を送るので、`サムネクリック → play → clear` の 3 段でファネルが見える。LP 埋め込みは `cta=signup` を付けており、終了後 CTA は LP ではなく `/signup` に向かう。

日本語ブログ埋め込み例:

```html
<iframe src="https://jazzify.jp/embed/code-run?id=demo_1&from=jazzpianodays" allow="midi; autoplay; fullscreen"></iframe>
```

英語ブログは `from=en_blog`。`from` はイベントの `embed_from` と、終了後 LP の `utm_content` に入る。

**GA4 管理画面での Key event 化（必須・手動）**: 管理 → イベント → `code_run_demo_play` / `code_run_demo_clear` をキーイベントとしてオン。コードだけではキーイベント扱いにならない。

探索レポートで `demo_id` × `embed_from` を切ると、記事群・デモ種別ごとのプレイ→クリア率が見える。

**週次 CLI**: `jazzify-ga-report` の `npm run ga:week`（末尾）または `npm run ga:code-run-demo`。`customEvent:embed_from` が未登録のときは iframe URL の `?from=`（`pagePathPlusQueryString`）から出所を推定する。

**GA4 カスタム次元（推奨）**: 管理 → カスタム定義 → イベントスコープで `embed_from` / `demo_id` を登録すると Data API の `customEvent:embed_from` が使える。

### iOS からの GA4 送信

ネイティブは `gtag.js` を使えないため、Measurement Protocol を **Netlify Function 経由**で送る。

- エンドポイント: `https://jazzify.jp/.netlify/functions/iosAnalyticsEvent`
- 実装: `ios/Jazzify/Analytics/AnalyticsTracker.swift`
- `api_secret` はサーバー側のみ（iOSバイナリに含めない）

---

## 2. Supabase ファネル（登録後の正本）

### テーブル

- `profiles` … `signup_platform`, `first_touch_*`, `ga_client_id`, `country`, `signup_device_*`
- `user_milestones` … `first_play_at`, `first_success_at`, `free_tier_wall_view_at`, `checkout_click_at`, `trial_start_at`, `paid_at`
- `subscriptions` / `subscription_events` … 課金
- `user_lesson_requirements_progress` … 課題クリア
- `user_assignment_starts` … 課題開始・MIDI

### 週次SQL

リポジトリ管理: [`scripts/analytics/`](../scripts/analytics/)

- 会員・導線全体: `weekly_members_overview.sql`
- メインクエスト課題: `weekly_main_quest_assignments.sql`
- UTM別マイルストーン: `weekly_funnel.sql`

Supabase SQL Editor または MCP `execute_sql` で実行。直近7日の新規登録者を対象にする。

### プラットフォーム別（追加クエリ例）

```sql
SELECT
  coalesce(p.signup_platform, 'unknown') AS platform,
  count(*) AS signups,
  count(m.first_play_at) AS first_played,
  count(m.first_success_at) AS first_success,
  count(m.free_tier_wall_view_at) AS wall_reached,
  count(m.checkout_click_at) AS checkout_clicks,
  count(s.trial_used_at) AS trials,
  count(*) FILTER (
    WHERE s.entitlement_state = 'active' AND s.status <> 'trial'
  ) AS paid
FROM profiles p
LEFT JOIN user_milestones m ON m.user_id = p.id
LEFT JOIN subscriptions s ON s.user_id = p.id
WHERE p.created_at >= now() - interval '7 days'
GROUP BY 1
ORDER BY signups DESC;
```

### 週次で見る6指標

1. 登録数
2. 初回プレイ率（`first_play_at`）
3. **初回成功率**（`first_success_at`）← 最重要
4. ペイウォール到達数
5. トライアル開始率
6. 有料転換数

会員レビューでは上記に加え、**メインクエスト課題クリア**と **UTM/SNS導線**も見る。

---

## 3. iOS ダウンロード数・キャンペーン（App Store Connect）

### 全体の DL 数

1. [App Store Connect](https://appstoreconnect.apple.com/) にログイン
2. **アプリ** → Jazzify → **アプリ分析**（Analytics）
3. **指標** で次を確認:
   - **初回ダウンロード数**（First Downloads）
   - **インプレッション**（App Store 上の表示）
   - **プロダクトページビュー**

### キャンペーン別 DL（パリィ → LP → App Store）

LP の App Store ボタンは、着地時の UTM（`first_touch`）から **App Store Campaign Link**（`ct` / 任意で `pt` / `mt=8`）を付与する。

| 経路 | 追えるもの | 追えないもの |
|---|---|---|
| パリィ（UTM付き）→ LP → **Web登録** | 個別ユーザーの `first_touch_*` | — |
| パリィ（UTM付き）→ LP → **App Store → iOS登録** | ASC のキャンペーン別 DL **集計** | 個別ユーザーへの紐づけ |
| SNS → App Store 直リンク | ASC 集計（投稿ごとに `ct` 付き URL を使う場合） | 個別ユーザーへの紐づけ |

**運用手順**

1. ASC → アプリ分析 → **キャンペーン** でプロバイダトークン（`pt`）を取得し、Netlify / `.env` に `VITE_APP_STORE_PROVIDER_TOKEN` を設定（任意だが推奨）
2. SNS 投稿の Jazzify リンクは必ず UTM 付きにする（例: `https://jazzify.jp/?utm_source=x&utm_campaign=parry01&utm_content=post1`）
3. ユーザーが LP から App Store を開くと `ct=x_parry01_post1` が付く → ASC キャンペーン別レポートで比較
4. App Store 直リンクを配る場合も同じ `ct` ルールで URL を作る（`src/utils/analytics/appStoreCampaignUrl.ts` の `buildAppStoreCampaignUrl`）

実装: `src/utils/analytics/appStoreCampaignUrl.ts`、`LpAppStoreButton`。

### 注意

- App Store の「ダウンロード」と Supabase の「登録」は別指標（DL → インストール → 起動 → 登録で漏斗が細る）
- Apple はインストール元（`ct`/`pt`）をアプリに渡さない。**個別ユーザーの DL 経路は DB に残らない**
- iOS ファネル（`first_open` 以降）は GA4 + `user_milestones` で見る。`first_open` はアプリ初回起動時に1回だけ送信
- iOS 登録時は `signup_platform=ios` に加え `signup_device_category` / `signup_os` を保存する。`first_touch_*` は Apple が経路を渡さないため `app_store` / `organic` 固定で埋める（Web の UTM とは意味が違う点に注意）

---

## 4. 広告（Google / X / Meta）を始めるとき

コード側の Meta Pixel / CAPI は実装済み（環境変数未設定時は無効）。運用着手時:

1. Meta Events Manager で Pixel を作成し、`VITE_META_PIXEL_ID` / `META_PIXEL_ID` / `META_CAPI_ACCESS_TOKEN` を Netlify（および Apple webhook 用に Supabase Edge Secrets）へ設定
2. マイグレーション `20261223010000_ad_measurement_identifiers.sql` を本番 DB に適用
3. GA4 の key event 化（`sign_up`, `start_trial`, `purchase`, `begin_checkout`）
4. Google Ads / X のコンバージョンタグ連携（必要な場合）
5. iOS: `Info.plist` の SKAdNetwork（Firebase 不要）

詳細は `docs/marketing-growth-review.md` 7章・9章・P2タスクを参照。

---

## 5. あえてやらないもの（コスト・複雑さ削減）

- Looker Studio
- BigQuery エクスポート
- GCP プロジェクト
- GA4 Data API による Supabase 日次取込
- Firebase Analytics

データが SQL で回しきれなくなった段階で、BigQuery または GA4 取込を検討する。  
（ローカルの `jazzify-ga-report` CLI による手動取得は最小構成に含める。）
