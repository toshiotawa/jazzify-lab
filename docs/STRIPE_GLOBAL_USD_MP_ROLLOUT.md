# 海外 Premium — Stripe Managed Payments ロールアウト

日本 Web Premium（JPY / 通常 Stripe Checkout）は変更しない。海外（USD）の**新規** Premium 購入のみ、フラグ ON 時に Stripe Checkout + Managed Payments へ向ける。

## フラグ

| 変数 | 層 | 役割 |
|------|-----|------|
| `VITE_ENABLE_STRIPE_GLOBAL_PREMIUM_CHECKOUT` | クライアント | `true` のとき海外 USD ユーザーが Stripe Checkout を使う |
| `STRIPE_ENABLE_GLOBAL_PREMIUM_CHECKOUT` | Netlify Functions | `true` のとき `createCheckoutSession` が USD MP セッションを作成 |

どちらも未設定または `false` の間は従来どおり Lemon Squeezy。

日本側は従来どおり `VITE_ENABLE_STRIPE_PREMIUM_CHECKOUT` / `STRIPE_ENABLE_PREMIUM_CHECKOUT` のみ。

## テストモード確認手順

本番キー・本番購入は使わない。

1. テストモードに lookup key `jazzify_premium_monthly_usd`（$24.99/月）と `jazzify_premium_yearly_usd`（$199/年）の Price があること。`tax_behavior=inclusive`、MP 対象の product tax code。
2. プレビューまたは `netlify dev` でテストキーを設定する。
   - `VITE_ENABLE_STRIPE_GLOBAL_PREMIUM_CHECKOUT=true`
   - `STRIPE_ENABLE_GLOBAL_PREMIUM_CHECKOUT=true`
   - `STRIPE_SECRET_KEY=sk_test_...`
   - `STRIPE_EXPECTED_LIVEMODE=false`
   - Webhook は API バージョン `2023-10-16`（本番 `we_1UgLfRA1EYnM1hyVyJ7oUZ7M` と同系）
3. 日本アカウント: JPY Checkout のまま。セッションに `managed_payments` が無いこと。
4. フラグ OFF の海外アカウント: Lemon URL のまま。
5. フラグ ON の海外アカウント: MP Checkout。表示 $24.99 / $199 に税が上乗せされないこと。`4242 4242 4242 4242` で支払い。
6. `checkout.session.completed`（webhook `2023-10-16`）に `subscription` があり、`payment_status` が `unpaid` でないこと。DB: `provider=stripe`、`billing_currency=USD`、`profiles.rank=premium`。
7. アプリ内解約で `rank=free`。月額⇔年額は USD lookup key のまま。
8. Lemon 加入済みテストユーザーは 409。Lemon の rank / subscription は不変。
9. iOS は StoreKit のまま。Customer Portal はテスト用 `bpc_` configuration で支払い方法変更ができること。

## マージ後の本番 Netlify 環境変数

ユーザー OK 後に設定し、**再ビルド**する（`VITE_` はビルド時埋め込み）。

- `VITE_ENABLE_STRIPE_GLOBAL_PREMIUM_CHECKOUT=true`
- `STRIPE_ENABLE_GLOBAL_PREMIUM_CHECKOUT=true`
- `STRIPE_BILLING_PORTAL_CONFIGURATION_ID=bpc_1UiuT8A1EYnM1hyVdfaggwOu`

変更しない: `VITE_ENABLE_STRIPE_PREMIUM_CHECKOUT`、`STRIPE_ENABLE_PREMIUM_CHECKOUT`、`STRIPE_JPY_AUTOMATIC_TAX`、`VITE_ENABLE_STRIPE_COACHING_CHECKOUT`（オフのまま）、本番 Webhook エンドポイントと API バージョン、`STRIPE_SECRET_KEY`。

フラグをどちらか OFF にすると新規海外購入は再び Lemon。既存 Stripe サブスクの更新・解約・Webhook は継続。

## レビュー担当

- 実装: Composer
- レビュー・マージ判断: Neon