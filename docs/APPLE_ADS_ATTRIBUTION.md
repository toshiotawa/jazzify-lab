# Apple Ads (AdServices) アトリビューション設計・運用ガイド

Jazzify iOS アプリにおける Apple Search Ads（Apple Ads）のインストール計測（`AdServices` / `AAAttribution.attributionToken()`）の仕様、分析 SQL、デプロイ手順、テスト時の注意点、およびプライバシーラベルへの影響をまとめる。

---

## 1. 計測対象と仕様概要

- **計測方式**: Apple `AdServices` フレームワーク（`AAAttribution.attributionToken()`）。**ATT（App Tracking Transparency）プロンプトなし・IDFA なし**で計測する。
- **対象ユーザー**: **新規インストール（および App Store 上の Redownload）のみ**。
  - `AppState.bootstrap()` で `AnalyticsTracker.trackFirstOpenIfNeeded()` が `jazzify_analytics_client_id` / `jazzify_analytics_first_open_sent` を書き込む**直前**に、両キーが未設定であることを確認して新規インストール判定を `UserDefaults` に確定・永続化する。
  - 既存アプリからのアップデートユーザーは `.skippedExistingInstall` として即座にスキップし、オーガニック件数（`attribution = false`）に混入しない。
- **ファネル計測**:
  - `installs`（`public.apple_ads_attributions`）
  - `sign_up`（`public.profiles`、`a.user_id` または `profiles.ga_client_id = analytics_client_id` で 1 インストール 1 プロフィールに結合）
  - `trial_start`（`public.user_milestones.trial_start_at` / `public.subscriptions`）
  - `purchase`（`public.user_milestones.paid_at` / `public.subscriptions` `provider = 'apple'`）
- **売上金額（Revenue）の扱い**:
  - `public.billing_invoices` は Stripe / Lemon Squeezy / Gumroad のみ記録対象であり、Apple IAP の決済金額を格納するテーブルは DB に存在しない。
  - そのため DB ビューでは契約到達数（`is_trial_started` / `is_purchased`）を集計し、**売上金額（`value`, `currency`）の計測・ROAS 分析は GA4**（`apple_ads_attribution` と `purchase` イベント）で行う。

---

## 2. 関連コンポーネント一覧

| レイヤ | ファイル | 役割 |
| :--- | :--- | :--- |
| DB マイグレーション | `supabase/migrations/20270102120000_apple_ads_attribution.sql` | `public.apple_ads_attributions` テーブル・インデックス・RLS・`public.view_apple_ads_attribution_funnel` ビュー |
| Supabase 設定 | `supabase/config.toml` | `[functions.apple-ads-attribution] verify_jwt = false` |
| Edge Function | `supabase/functions/apple-ads-attribution/index.ts`, `handler.ts` | Apple AdServices API 照会（404 は 5 秒待機で最大 3 回試行）、冪等保存（`record`）、認証後紐付け（`link`） |
| Netlify プロキシ | `netlify/functions/iosAnalyticsEvent.ts` | GA4 Measurement Protocol `ALLOWED_EVENTS` に `'apple_ads_attribution'` を許可 |
| iOS | `ios/Jazzify/Analytics/AnalyticsClientID.swift` | 既存インストール判定ヘルパー `hasExistingInstallSignals` |
| iOS | `ios/Jazzify/Analytics/AppleAdsAttributionService.swift` | 状態機械（`actor`）、リトライ／バックオフ（30秒クールダウン、最大12回・7日上限）、未ログイン→ログイン後 `link` |
| iOS | `ios/Jazzify/Analytics/AnalyticsTracker.swift` | 確定時に 1 回だけ GA4 イベント `apple_ads_attribution` を送信 |
| iOS ライフサイクル | `ios/Jazzify/App/AppState.swift`, `ios/Jazzify/App/JazzifyApp.swift` | 初回判定確定、起動時実行、ログイン後リンク、フォアグラウンド／ネットワーク復帰時再試行 |
| Privacy / Xcode | `ios/Jazzify/PrivacyInfo.xcprivacy`, `ios/project.yml`, `ios/Jazzify.xcodeproj/project.pbxproj` | `AdServices.framework` weak-link、`NSPrivacyCollectedDataTypeAdvertisingData` 宣言 |

---

## 3. 結果の確認方法（分析 SQL 例）

`public.apple_ads_attributions` および `public.view_apple_ads_attribution_funnel` は `anon` / `authenticated` からのアクセスを禁止し、`service_role` 専用にしている。**Supabase Dashboard → SQL Editor**（または `service_role` 権限）で以下を実行する。

### 3.1 キャンペーン・キーワード別のインストール〜課金ファネル（直近 30 日）

```sql
SELECT
  attribution,
  campaign_id,
  ad_group_id,
  keyword_id,
  country_or_region,
  count(*) AS installs,
  count(*) FILTER (WHERE is_signed_up) AS sign_ups,
  count(*) FILTER (WHERE is_trial_started) AS trial_starts,
  count(*) FILTER (WHERE is_purchased) AS purchases,
  round(100.0 * count(*) FILTER (WHERE is_signed_up) / nullif(count(*), 0), 1) AS install_to_signup_pct,
  round(100.0 * count(*) FILTER (WHERE is_trial_started) / nullif(count(*) FILTER (WHERE is_signed_up), 0), 1) AS signup_to_trial_pct,
  round(100.0 * count(*) FILTER (WHERE is_purchased) / nullif(count(*), 0), 2) AS install_to_purchase_pct
FROM public.view_apple_ads_attribution_funnel
WHERE installed_at >= now() - interval '30 days'
GROUP BY 1, 2, 3, 4, 5
ORDER BY installs DESC;
```

### 3.2 日別・オーガニック vs Apple Ads 内訳

```sql
SELECT
  date_trunc('day', installed_at AT TIME ZONE 'Asia/Tokyo')::date AS install_date_jst,
  count(*) AS total_installs,
  count(*) FILTER (WHERE attribution = true) AS apple_ads_installs,
  count(*) FILTER (WHERE attribution = false) AS organic_installs,
  count(*) FILTER (WHERE attribution = true AND is_trial_started) AS apple_ads_trials,
  count(*) FILTER (WHERE attribution = true AND is_purchased) AS apple_ads_purchases
FROM public.view_apple_ads_attribution_funnel
WHERE installed_at >= now() - interval '30 days'
GROUP BY 1
ORDER BY 1 DESC;
```

### 3.3 クリエイティブ（`ad_id`）・配信面（`supply_placement`）・クレーム種別別

```sql
SELECT
  campaign_id,
  ad_id,
  supply_placement,
  claim_type,
  conversion_type,
  count(*) AS installs,
  count(*) FILTER (WHERE is_signed_up) AS sign_ups,
  count(*) FILTER (WHERE is_trial_started) AS trial_starts,
  count(*) FILTER (WHERE is_purchased) AS purchases
FROM public.view_apple_ads_attribution_funnel
WHERE attribution = true
  AND installed_at >= now() - interval '30 days'
GROUP BY 1, 2, 3, 4, 5
ORDER BY installs DESC;
```

### 3.4 GA4 での確認ポイント

iOS アプリはアトリビューション確定時に 1 度だけ `apple_ads_attribution` イベントを送信する（パラメータ: `attribution`, `campaign_id`, `ad_group_id`, `keyword_id`, `ad_id`, `conversion_type`, `claim_type`, `country`, `platform`）。
GA4 レポートでディメンション別集計・売上（`purchase` イベントの収益）と突合する場合は、GA4 管理画面 → **カスタム定義** で上記パラメータをイベントスコープのカスタムディメンションとして登録する。

---

## 4. デプロイ手順（実施順序厳守）

> **重要**: 必ず **サーバー側（DB・Edge Function・Netlify）を先にデプロイ** してから、新しい iOS ビルドを App Store にリリースする。iOS を先に公開すると、初回起動時の Edge Function 呼び出しが 404 になり、ユーザーが `.pending` のまま滞留する。

1. **DB マイグレーション適用**:
   - [docs/agents/supabase-migrations.md](agents/supabase-migrations.md) の手順に従い、`supabase/migrations/20270102120000_apple_ads_attribution.sql` をリモートへ適用する（`supabase migration list` で適用確認）。
2. **Supabase Edge Function デプロイ**:
   ```bash
   supabase functions deploy apple-ads-attribution --no-verify-jwt
   ```
   - `supabase/config.toml` でも `[functions.apple-ads-attribution] verify_jwt = false` を定義済み。
3. **Netlify Function デプロイ**:
   - `netlify/functions/iosAnalyticsEvent.ts` の `ALLOWED_EVENTS` 更新を含むブランチ／本番をデプロイする（これがないと GA4 の `apple_ads_attribution` イベントが HTTP 400 でドロップされる）。
4. **iOS アプリビルド・提出**:
   - 新しいビルドを作成し、App Store Connect のプライバシーラベルを確認のうえ提出する。

---

## 5. テスト・検証時の注意点

- **シミュレータの挙動**:
  - `AAAttribution.attributionToken()` は **実機のみ** で有効なトークンを返す。iOS シミュレータではサポート対象外としてエラーになるため、本実装ではクラッシュさせずに `.unsupportedPlatform`（完了／スキップ扱い）へ遷移し、無限リトライを防いでいる。
- **実機（開発ビルド / TestFlight / Developer Mode）のレスポンス**:
  - 実機のデバッグビルド等で `AAAttribution.attributionToken()` を取得して Apple API へ送信すると、Apple のテスト用ダミーペイロード（例: `orgId: 1234567890` 等）が返ることがある。本番集計時は必要に応じて `org_id = 1234567890` をテストデータとして除外すること。
- **年齢・性別ターゲティング設定のキャンペーン**:
  - Apple Ads 側で **年齢（Age）または性別（Gender）ターゲティング** を有効にしたキャンペーンからのインストールは、Apple のプライバシー仕様により `attribution = false` として返却される（詳細パラメータも返らない）。キャンペーン設計時は「すべてのユーザー（All Users）」を推奨。
- **404 リトライと初回起動遅延**:
  - インストール直後は Apple 側のアトリビューション確定が間に合わず `404` が返る場合がある。Edge Function 内で 5 秒間隔で最大 3 回リトライし、それでも 404 の場合は `retry_later` を返して iOS 側で次回起動／フォアグラウンド復帰／通信回復時に再試行する（最大 12 回・初回検知から 7 日間まで）。

---

## 6. Privacy Manifest と App Store Privacy Label への影響

- **`ios/Jazzify/PrivacyInfo.xcprivacy`**:
  - `NSPrivacyTracking` は **`false` のまま維持**（AdServices は Apple ファーストパーティのインストール計測であり、他社アプリ／サイト横断トラッキングや IDFA 利用には該当しない）。
  - `NSPrivacyCollectedDataTypes` に **`NSPrivacyCollectedDataTypeAdvertisingData`** を追加済み:
    - `NSPrivacyCollectedDataTypeLinked`: `true`（`user_id` / `ga_client_id` に紐付けて保存するため）
    - `NSPrivacyCollectedDataTypeTracking`: `false`
    - `NSPrivacyCollectedDataTypePurposes`: `NSPrivacyCollectedDataTypePurposeAnalytics`, `NSPrivacyCollectedDataTypePurposeDeveloperAdvertising`
- **App Store Connect（リリース前手動確認）**:
  - App Store Connect → **App Privacy（アプリのプライバシー）** に **Advertising Data（広告データ）** を追加し、「Analytics」「Developer's Advertising or Marketing」・「Linked to User: Yes」・「Tracking: No」に設定する。
  - `/privacy/ios` のプライバシーポリシー記載内容とも整合しているか確認する。
