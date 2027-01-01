# Apple Ads (AdServices) アトリビューション設計・運用ガイド

Jazzify iOS アプリにおける Apple Search Ads（Apple Ads）のインストール計測（`AdServices` / `AAAttribution.attributionToken()`）の仕様、分析 SQL、デプロイ手順、テスト時の注意点、およびプライバシーラベルへの影響をまとめる。

---

## 1. 計測対象と仕様概要

- **計測方式**: Apple `AdServices` フレームワーク（`AAAttribution.attributionToken()`）。**ATT（App Tracking Transparency）プロンプトなし・IDFA なし**で計測する。
- **対象ユーザー**: **新規インストール（および App Store 上の Redownload）のみ**。
  - `AppState.bootstrap()` で `AnalyticsTracker.trackFirstOpenIfNeeded()` が `jazzify_analytics_client_id` / `jazzify_analytics_first_open_sent` を書き込む**直前**に、両キーが未設定であることを確認して新規インストール判定を `UserDefaults` に確定・永続化する。
  - 既存アプリからのアップデートユーザーは `.skippedExistingInstall` として即座にスキップし、オーガニック件数（`attribution = false`）に混入しない。
- **ファネル計測（`public.view_apple_ads_attribution_funnel`）**:
  - `installs`（`public.apple_ads_attributions`）
  - `is_signed_up` / `is_new_signup`（`public.profiles`、`a.user_id` または `profiles.ga_client_id = analytics_client_id` で 1 インストール 1 プロフィールに結合）:
    - `is_signed_up`: 紐付いたプロフィールが存在する（再インストール後の既存アカウントログインも含む）。
    - `is_new_signup`: `p.id IS NOT NULL AND p.created_at >= a.created_at - interval '1 hour'`。再インストール後の既存アカウントログインを新規登録に含めないため、**ファネル集計（`sign_ups`）では `is_new_signup` を使用する**。
  - `is_trial_started`（`is_new_signup` かつ `user_milestones.trial_start_at` / `subscriptions.trial_used` / `subscriptions.trial_used_at` / `subscriptions.status = 'trial'` のいずれか）
  - `is_purchased` / `first_paid_at`:
    - **重要**: iOS クライアントがフリートライアル開始時にも `user_milestones.paid` を記録し得るため、`user_milestones.paid_at` は使用しない。
    - 代わりに `public.subscription_events`（`provider = 'apple'`）から課金実績を導出する（`is_new_signup` のみ対象）。
    - 有料開始: `SUBSCRIBED` / `SUBSCRIBED:INITIAL_BUY` / `SUBSCRIBED:RESUBSCRIBE` / `OFFER_REDEEMED`（サブタイプ含む）のうち、`payload->'transactionInfo'->>'offerDiscountType'` が `'FREE_TRIAL'` でないもの。
    - トライアル転換: `DID_RENEW`（サブタイプ含む、かつ `offerDiscountType` が `'FREE_TRIAL'` でないもの）。
    - 併せて `first_paid_at` および現在の `subscription_status` / `subscription_entitlement_state` を公開する。
- **売上金額（Revenue）の扱い**:
  - `public.billing_invoices` は Stripe / Lemon Squeezy / Gumroad のみ記録対象であり、Apple IAP の決済金額を格納するテーブルは DB に存在しない。
  - そのため DB ビューでは契約到達数（`is_trial_started` / `is_purchased`）を集計し、**売上金額（`value`, `currency`）の計測・ROAS 分析は GA4**（`apple_ads_attribution` と `purchase` イベント）で行う。

---

## 2. 関連コンポーネント一覧

| レイヤ | ファイル | 役割 |
| :--- | :--- | :--- |
| DB マイグレーション | `supabase/migrations/20270102120000_apple_ads_attribution.sql` | `public.apple_ads_attributions`（`token_hash` 部分ユニークインデックス含む）、trigger 関数（`search_path` 固定・実行権制限）、RLS、`public.view_apple_ads_attribution_funnel` |
| Supabase 設定 | `supabase/config.toml` | `[functions.apple-ads-attribution] verify_jwt = false` |
| Edge Function | `supabase/functions/apple-ads-attribution/index.ts`, `handler.ts` | UUID 検証、8KB ボディ上限、SHA-256 `token_hash` 重複検出（別 `analytics_client_id` での再利用は Apple API を呼ばず `status: "invalid", reason: "token_reused"`）、Apple API 照会（タイムアウト 5 秒・404 待機 5 秒・最大 3 回、最悪約 25 秒、非 200 ボディキャンセル）、認証一致時のみ `linked_user_id` 返却 |
| Netlify プロキシ | `netlify/functions/iosAnalyticsEvent.ts` | GA4 Measurement Protocol `ALLOWED_EVENTS` に `'apple_ads_attribution'` を許可 |
| iOS | `ios/Jazzify/Analytics/AnalyticsClientID.swift` | 既存インストール判定ヘルパー `hasExistingInstallSignals` |
| iOS | `ios/Jazzify/Analytics/AppleAdsAttributionService.swift` | 状態機械（`actor`、`inFlightLink` 再入防止、`clock.now()` 完了時刻基準のリトライ／期限判定、`status == "invalid"` ターミナル扱い、`record` タイムアウト 60 秒） |
| iOS | `ios/Jazzify/Analytics/AnalyticsTracker.swift` | 確定時に 1 回だけ GA4 イベント `apple_ads_attribution` を送信 |
| iOS ライフサイクル | `ios/Jazzify/App/AppState.swift`, `ios/Jazzify/App/JazzifyApp.swift` | 初回判定確定、起動時実行、ログイン後リンク、フォアグラウンド／ネットワーク復帰時再試行（`handleForeground` 経由で未リンクも再試行） |
| Privacy / Web | `ios/Jazzify/PrivacyInfo.xcprivacy`, `src/components/legal/privacyContent.ts` | `AdServices.framework` weak-link、`NSPrivacyCollectedDataTypeAdvertisingData` 宣言、`/privacy/ios`（8 言語）への AdServices 記載 |
| Xcode | `ios/project.yml`, `ios/Jazzify.xcodeproj/project.pbxproj` | `AdServices.framework` weak-link、新規ソース／テスト登録 |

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
  count(*) FILTER (WHERE is_new_signup) AS sign_ups,
  count(*) FILTER (WHERE is_trial_started) AS trial_starts,
  count(*) FILTER (WHERE is_purchased) AS purchases,
  round(100.0 * count(*) FILTER (WHERE is_new_signup) / nullif(count(*), 0), 1) AS install_to_signup_pct,
  round(100.0 * count(*) FILTER (WHERE is_trial_started) / nullif(count(*) FILTER (WHERE is_new_signup), 0), 1) AS signup_to_trial_pct,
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
  count(*) FILTER (WHERE attribution = true AND is_new_signup) AS apple_ads_new_signups,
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
  count(*) FILTER (WHERE is_new_signup) AS sign_ups,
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

> **重要**: 必ず **サーバー側（DB・Edge Function・Netlify / Web）を先にデプロイ** してから、新しい iOS ビルドを App Store にリリースする。iOS を先に公開すると、初回起動時の Edge Function 呼び出しが 404 になり、ユーザーが `.pending` のまま滞留する。

1. **DB マイグレーション適用**:
   - [docs/agents/supabase-migrations.md](agents/supabase-migrations.md) の手順に従い、`supabase/migrations/20270102120000_apple_ads_attribution.sql` をリモートへ適用する（`supabase migration list` で適用確認）。
   - 前提テーブル: `public.profiles`（`ga_client_id` 含む）、`public.user_milestones`、`public.subscriptions`、`public.subscription_events` が存在すること。
   - `token_hash` 部分ユニークインデックス（`apple_ads_attributions_token_hash_uidx`）と `view_apple_ads_attribution_funnel`、`update_apple_ads_attributions_updated_at` 権限が反映されていることを確認する。
2. **Supabase Edge Function デプロイ**:
   ```bash
   supabase functions deploy apple-ads-attribution --no-verify-jwt
   ```
   - `supabase/config.toml` でも `[functions.apple-ads-attribution] verify_jwt = false` を定義済み。初回起動時は anon key のみで `record` を呼び出し、認証時・ログイン後は user JWT で `user_id` を紐付ける（`linked_user_id` は認証済みユーザー本人に一致する場合のみ返却される）。
3. **Netlify / Web デプロイ**:
   - `netlify/functions/iosAnalyticsEvent.ts` の `ALLOWED_EVENTS` 更新と、`src/components/legal/privacyContent.ts`（`/privacy/ios` 8 言語のセクション 8）を含むブランチ／本番をデプロイする。
4. **iOS アプリビルド・提出**:
   - 新しいビルドを作成し、App Store Connect のプライバシーラベルおよび `/privacy/ios` の公開内容を確認のうえ提出する。

---

## 5. テスト・検証時の注意点

- **シミュレータの挙動**:
  - `AAAttribution.attributionToken()` は **実機のみ** で有効なトークンを返す。iOS シミュレータではサポート対象外としてエラーになるため、本実装ではクラッシュさせずに `.unsupportedPlatform`（完了／スキップ扱い）へ遷移し、無限リトライを防いでいる。
- **実機（開発ビルド / TestFlight / Developer Mode）のレスポンス**:
  - 実機のデバッグビルド等で `AAAttribution.attributionToken()` を取得して Apple API へ送信すると、Apple のテスト用ダミーペイロード（例: `orgId: 1234567890` 等）が返ることがある。本番集計時は必要に応じて `org_id = 1234567890` をテストデータとして除外すること。
- **トークン再利用（`token_reused`）の挙動**:
  - サーバーは `attribution_token` の SHA-256 ハッシュ（`token_hash`）を保持し、異なる `analytics_client_id` から同一トークンが再送された場合は Apple API を呼ばず `{ status: "invalid", reason: "token_reused" }` を返す。iOS 側では `.terminalInvalid` としてリトライを停止する。実機でアプリを削除せず `UserDefaults` だけ消去してテストすると、Apple 側が短時間キャッシュした同一トークンで `token_reused` になることがあるため、再テスト時はアプリ再インストールまたは DB テスト行の削除を行うこと。
- **年齢・性別ターゲティング設定のキャンペーン**:
  - Apple Ads 側で **年齢（Age）または性別（Gender）ターゲティング** を有効にしたキャンペーンからのインストールは、Apple のプライバシー仕様により `attribution = false` として返却される（詳細パラメータも返らない）。キャンペーン設計時は「すべてのユーザー（All Users）」を推奨。
- **404 リトライと初回起動遅延**:
  - インストール直後は Apple 側のアトリビューション確定が間に合わず `404` が返る場合がある。Edge Function 内でタイムアウト 5 秒・404 待機 5 秒・最大 3 回（最悪約 25 秒、iOS `record` リクエストタイムアウトは 60 秒）リトライし、それでも 404 の場合は `retry_later` を返して iOS 側で次回起動／フォアグラウンド復帰／通信回復時に再試行する（完了時刻から 30 秒クールダウン、最大 12 回・初回検知から 7 日間まで）。

---

## 6. Privacy Manifest・App Store Privacy Label・プライバシーポリシーへの影響

- **`ios/Jazzify/PrivacyInfo.xcprivacy`**:
  - `NSPrivacyTracking` は **`false` のまま維持**（AdServices は Apple ファーストパーティのインストール計測であり、他社アプリ／サイト横断トラッキングや IDFA 利用には該当しない）。
  - `NSPrivacyCollectedDataTypes` に **`NSPrivacyCollectedDataTypeAdvertisingData`** を追加済み:
    - `NSPrivacyCollectedDataTypeLinked`: `true`（`user_id` / `ga_client_id` に紐付けて保存するため）
    - `NSPrivacyCollectedDataTypeTracking`: `false`
    - `NSPrivacyCollectedDataTypePurposes`: `NSPrivacyCollectedDataTypePurposeAnalytics`, `NSPrivacyCollectedDataTypePurposeDeveloperAdvertising`
- **プライバシーポリシー（`src/components/legal/privacyContent.ts` の `/privacy/ios` 8 言語）**:
  - `iosPrivacyJa`, `iosPrivacyEn`, `iosPrivacyDe`, `iosPrivacyFr`, `iosPrivacyKo`, `iosPrivacyZhHant`, `iosPrivacyIt`, `iosPrivacyEs` の各セクション 8（アナリティクス・広告関連）に、Apple の AdServices（Apple Ads アトリビューション）を利用してキャンペーン・キーワード単位のインストール計測を行い、結果をアプリのアナリティクス ID およびログイン後のアカウントに紐付けて広告効果測定・分析のために保存すること、また ATT プロンプト表示・IDFA 取得・他社アプリ横断トラッキングを行わないことを明記済み（Web 版ポリシーは変更なし）。
- **App Store Connect（リリース前手動確認）**:
  - App Store Connect → **App Privacy（アプリのプライバシー）** に **Advertising Data（広告データ）** を追加し、「Analytics」「Developer's Advertising or Marketing」・「Linked to User: Yes」・「Tracking: No」に設定する。
  - `/privacy/ios` のプライバシーポリシー記載内容とも整合しているか確認する。
