# Discord 有料会員コミュニティ連携 — セットアップ手順

Jazzify の有料会員向け Discord サーバー（日本語 / 海外）を運用するための手動セットアップ手順です。
アプリ側の OAuth 連携・日次キックは Supabase Edge Functions が担当します。

## 必要な Discord プラン

| 項目 | 必要？ |
|------|--------|
| Discord アカウント | 必須（無料） |
| サーバー作成 | 無料 |
| Community サーバー | 無料（推奨） |
| Bot / OAuth2 アプリ | 無料 |
| Server Boost (Nitro) | 任意（音質向上など） |

**Discord 側に月額課金プランは不要**です。

---

## 1. サーバーを 2 つ作成

1. **Jazzify（日本語）** — 日本語 UI ユーザー向け
2. **Jazzify Global（英語）** — 英語 UI ユーザー向け

### 1-1. Community を有効化

各サーバー: **サーバー設定 → Community → Community サーバーとして有効化**

- アナウンスチャンネル
- ルール同意（Rules Screening）
- ウェルカム画面

が使えます。

### 1-2. チャンネル構成

| 日本語 | 英語 | 種類 | 権限 |
|--------|------|------|------|
| `#お知らせ` | `#announcements` | アナウンス | `@everyone` 送信拒否、Admin のみ |
| `#雑談` | `#general` | テキスト | 一般会員可 |
| `#練習日記` | `#practice-log` | テキスト | 一般会員可 |
| `音声` | `Voice` | ボイス | 一般会員可 |

### 1-3. ロール・権限

- `Admin` ロールを作成（運営用）
- 一般会員は `@everyone` のまま（プレミアム / コーチングで権限差なし）
- **`@everyone` の「招待を作成」をオフ** — Bot 経由以外で参加させない
- 既存の招待リンクは削除
- **認証レベル: 低（メール認証済み）** 推奨（「中」以上だと OAuth 参加が失敗しやすい）

### 1-4. サーバー ID を控える

Discord 設定 → 詳細設定 → **開発者モード ON** → サーバー右クリック → **ID をコピー**

- `DISCORD_GUILD_ID_JA` = 日本語サーバー ID
- `DISCORD_GUILD_ID_EN` = 海外サーバー ID

---

## 2. Developer Portal でアプリ作成

https://discord.com/developers/applications

1. **New Application** → 名前「Jazzify」
2. **OAuth2**
   - Client ID / Client Secret を控える
   - **Redirects** に追加:
     ```
     https://<project-ref>.supabase.co/functions/v1/discord-oauth-callback
     ```
3. **Bot**
   - Bot を追加 → Token を控える
   - **Public Bot**: オフ
   - Privileged Gateway Intents: 不要
4. **Bot を両サーバーに招待**
   - OAuth2 → URL Generator
   - Scopes: `bot`
   - Bot Permissions: **Create Instant Invite** + **Kick Members**（整数 `3`）
   - 生成 URL で日本語・海外サーバー両方に追加
5. 両サーバーで Bot ロールが `@everyone` より**上**にあることを確認

---

## 3. Supabase Secrets

Dashboard → **Edge Functions → Secrets** または CLI:

```bash
supabase secrets set \
  DISCORD_CLIENT_ID="..." \
  DISCORD_CLIENT_SECRET="..." \
  DISCORD_BOT_TOKEN="..." \
  DISCORD_GUILD_ID_JA="..." \
  DISCORD_GUILD_ID_EN="..." \
  DISCORD_REDIRECT_URI="https://<project-ref>.supabase.co/functions/v1/discord-oauth-callback" \
  APP_BASE_URL="https://jazzify.jp"
```

| Secret | 説明 |
|--------|------|
| `DISCORD_CLIENT_ID` | OAuth2 Client ID |
| `DISCORD_CLIENT_SECRET` | OAuth2 Client Secret |
| `DISCORD_BOT_TOKEN` | Bot Token |
| `DISCORD_GUILD_ID_JA` | 日本語サーバー ID |
| `DISCORD_GUILD_ID_EN` | 海外サーバー ID |
| `DISCORD_REDIRECT_URI` | OAuth callback URL（Portal と一致必須） |
| `APP_BASE_URL` | 連携完了後のリダイレクト先（例: `https://jazzify.jp`） |

---

## 4. Edge Functions のデプロイ

```bash
supabase functions deploy discord-link-start
supabase functions deploy discord-oauth-callback
supabase functions deploy discord-sync-members
```

`supabase/config.toml` で `discord-oauth-callback` は `verify_jwt = false` です。

---

## 5. 日次キック Cron の設定

Supabase Dashboard → **Integrations → Cron**（または Scheduled Functions）

| 項目 | 値 |
|------|-----|
| Function | `discord-sync-members` |
| Schedule | `0 18 * * *`（UTC 18:00 = JST 03:00） |
| Authorization | `Bearer <SUPABASE_SERVICE_ROLE_KEY>` |

`profiles.rank = free` かつ `is_admin = false` の連携ユーザーを Discord からキックします。

---

## 6. 動作確認

1. 有料会員でログイン → ダッシュボード「有料会員専用Discordサーバー」→ **参加**
2. Discord 認可 → 対応サーバーに参加していること
3. Rules Screening 有効時はルール同意後に発言可能
4. プレミアム資格のないテスト会員を使い、`discord-sync-members` で退出することを確認。表示用 rank の変更だけで購読中の会員を退出させない。
5. rank を戻して再連携できること

---

## トラブルシューティング

| 症状 | 対処 |
|------|------|
| 40002 Account verification required | ユーザーの Discord メール認証、サーバー認証レベルを「低」に |
| 403 Missing Permissions | Bot に Kick + Create Instant Invite、ロール順序を確認 |
| OAuth redirect mismatch | `DISCORD_REDIRECT_URI` と Developer Portal の Redirects を完全一致 |
| 参加後に発言できない | Rules Screening のルール同意が必要（pending 状態） |
| iOS で OAuth 後に WEB ログインへ落ちる | Edge Function を再デプロイ。iOS は `jazzify://discord` に戻す |

## コーチング練習メモの共有

1. 日本語サーバーの `#練習日記` と海外サーバーの `#practice-log` をテキストチャンネルとして用意する。すでにある場合は再利用する。共有先は会員コミュニティ内に限り、外部向けの案内・公開チャンネルは使わない。
2. 両チャンネルで Jazzify Bot に **View Channel** と **Send Messages** を許可する。Bot に Manage Channels や Administrator を付与する必要はない。
3. チャンネルごとの ID をコピーし、Supabase の既存 Discord Secrets に `DISCORD_PRACTICE_CHANNEL_ID_JA` と `DISCORD_PRACTICE_CHANNEL_ID_EN` を追加する。既存の `DISCORD_GUILD_ID_JA` / `DISCORD_GUILD_ID_EN` も正しいことを確認する。
4. マイグレーション `20261215140000_coaching_discord_diary_posts.sql` を適用し、`supabase functions deploy coaching-discord-diary` で Edge Function を配備してから、アプリを更新する。
5. テスト会員でチェックの初期値がオンであることを確認する。オンで提出すると連携先のサーバーだけに届き、オフならアプリ内保存だけになる。未連携・設定不足・チャンネル ID とサーバーの不一致の場合は共有欄を出さない。本番で実際の利用者のメモを使った試験はしない。

共有するのは、入力した練習メモのみが標準。別のチェック欄をオンにすると、その日の課題名も共有する。課題のチェック欄の初期値はオフで、合否・ランクは含めない。講師向けの他の情報を集めたり、既存メモを遡って自動投稿したりはしない。長すぎるメモや Discord 側の失敗では、アプリ保存を取り消さず、投稿できなかった（または確認できなかった）旨を表示する。通信結果が不明なときは二重投稿を避けるため自動再送しない。

### Discord サーバー参加と練習日記の資格

Discord サーバーは有効なプレミアム会員（および従来どおり運営管理者）向け。連携開始・OAuth の完了時・既存の自動退出は同じサーバー判定を使う。プレミアムの購読レコードがある場合、表示用ランクより優先する。レコードがない従来会員は管理側で設定された既存のプレミアム系ランクを利用する。コーチング購読やコーチングランクだけではサーバーに参加できない。練習日記には有効なプレミアムとコーチングの双方が必要で、運営管理者というだけでは受講者ロールを付与しない。請求や契約の失効処理には変更を加えない。

### 会員限定チャンネルの受講資格同期

- メンバー権限を付与するのは、Jazzifyで現在コーチング受講資格があり、当該サーバーに連携済みの本人だけ。管理者としてJazzifyをプレビューできるだけでは付与しない。Discordサーバーの管理者自身の権限には影響しない。
- 各サーバーの専用の会員ロールIDを `DISCORD_COACHING_ROLE_ID_JA` / `_EN` に、既存のJazzify BotロールIDを `DISCORD_PRACTICE_BOT_ROLE_ID_JA` / `_EN` に設定する。公開チャンネルのIDは使わない。練習日記チャンネルでは `@everyone` に View Channel を拒否し、明示的な View Channel 許可は各サーバーの専用会員ロールとBotロールに限る。
- Botには **Manage Roles** が必要。Botロールを専用会員ロールより上、スタッフ等のロールより下に配置する。Administrator や Kick Members の追加は不要。専用会員ロールにはサーバー管理権限を付けず、手作業で別のユーザーに配布しない。
- `20261215141000_coaching_discord_access.sql` も適用し、`discord-sync-coaching-access` を配備する。既存の `DISCORD_CRON_SECRET` を用い、非公開のSupabase Cronからこの専用関数を5分ごとに1件ずつ起動する。既存の `discord-sync-members` はスケジュールを変更せず再配備する。マイグレーションの後、`discord-link-start` と `discord-oauth-callback` も再配備してから Web/iOS を更新する。新ロールの付与・失効反映には次の同期まで時間がかかる。同期限界・エラーはレスポンスの件数とCron履歴を確認する。移行・停止時は、同期や設定を外す前に旧ロールの閲覧権限の取り消しを確認する。
- 配備前に、両サーバーで受講者の付与・閲覧、通常会員の非表示、失効・解除によるロール削除をテストアカウントで確認する。公開側に同名チャンネルがあっても触れない。アプリの共有欄と送信は、Discord側でも該当ロールが確認できる場合だけ利用可能。
