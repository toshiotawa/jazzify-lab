# App Store 審査提出用文案（Jazzify iOS 1.5.18）

App Store Connect への貼り付け用です。画面名とボタン名は、次の実装に合わせています。

- タブ: [GuestTabView.swift](Jazzify/Main/GuestTabView.swift)、[MainTabView.swift](Jazzify/Main/MainTabView.swift)
- ライブラリ: [PhraseLibraryView.swift](Jazzify/EarTraining/View/PhraseLibraryView.swift)
- 地域別の販売商品: [PhrasePractice.swift](Jazzify/EarTraining/Engine/PhrasePractice.swift) の `SalesPlan` と `PhraseShell`
- 購入画面: [SubscriptionView.swift](Jazzify/IAP/SubscriptionView.swift)
- アカウント: [SettingsView.swift](Jazzify/Main/SettingsView.swift)

| 貼り付け先 | 使う節 |
|---|---|
| App Review Information → Notes | 1 |
| サブスクリプション個別ページの審査メモ | 3 |
| App Store の説明文 | 4 |
| このバージョンの新機能 | 5 |

## 提出前に App Store Connect で確認すること

- 審査用アカウントのメールアドレスとパスワードは、**Sign-in required** の欄に直接入力する。この文書には書かない。
- 審査用アカウントは未契約で、管理者権限がないこと。メールアドレスは `Config.passwordLoginEmails` に登録済みのものを使う。
- `jp.jazzify.premium.monthly`（ライブラリ）に無料トライアルを設定していないこと。アプリはこの商品のトライアルを案内しない。
- `jp.jazzify.coaching.monthly`（ライブラリ＋レッスン）に7日間の無料トライアルを設定していること。設定しない場合は、3と4のトライアルの記載を削る。
- 両商品の表示名、価格、販売地域が、3の内容と合っていること。
- 7の新しい画面収録とスクリーンショットに差し替えたこと。

---

## 1. App Review Notes（英語・貼り付け用）

```
WHAT THE APP DOES
Jazzify is a jazz practice app. Users listen to a short phrase, read the score, and play it back in up to 12 keys. The app checks the notes and shows accuracy and a rank. Notes can be played with the on-screen keyboard, the microphone, or a MIDI keyboard.

SIGN-IN
Please use the review account entered in the Sign-in required fields.
1. Open the Account tab and tap Log In.
2. Enter the review email address and tap the button below it. A password field appears for this account.
3. Enter the password and sign in.
Other users sign in with a one-time code sent by email. Password sign-in is enabled for the review account so that no email access is needed.
The review account has no subscription.

TABS
- Library and Account are shown to everyone.
- Lessons is shown when the App Store storefront is Japan and the app language is Japanese. It is also shown to users who already have a Lesson subscription.

FREE CONTENT, NO ACCOUNT NEEDED
1. Open the Library tab and tap "Try Major 7th Phrase 1".
2. On the start screen, choose Touch, Microphone, or MIDI under "Note input", then start.
3. Listen to the example and play it back. The result screen shows accuracy and a rank.
Major 7th Phrase 1 can be practiced for free in all 12 keys. Listening examples and scores can be opened for the other phrases as well.

SUBSCRIPTION
1. Sign in with the review account.
2. In the Library tab, tap a phrase with a lock icon, then tap "View plans".
   Alternative path: Account tab > Billing > Subscriptions.
3. The screen shows the plan name, price, billing period, renewal terms, Terms of Use, Privacy Policy, and Restore Purchases.
4. Tap the purchase button at the bottom to open the In-App Purchase sheet.

One plan is offered to new subscribers in each storefront:
- Outside Japan: Library (Monthly), jp.jazzify.premium.monthly
- Japan: Library + Lesson, jp.jazzify.coaching.monthly
To review the Japan plan, please use a sandbox account with the Japan storefront. Set the app language to Japanese in the Account tab to see the Lessons tab.

MICROPHONE
Access is requested only when the user selects Microphone as the note input. Audio is used to detect the notes being played. If access is denied, Touch and MIDI still work.

MIDI
Connect a MIDI keyboard and select MIDI under "Note input". A MIDI keyboard is optional.

ACCOUNT DELETION
Account tab > Account Actions > Delete Account.
If a paid period is still active, the app asks the user to cancel the subscription and wait until the period ends.

CHANGES IN THIS VERSION
- Added the Phrase Library.
- The app can be tried without signing in.
- The tabs are now Library and Account, plus Lessons where offered. The previous Top and Survival tabs were removed.
- The subscription screen now shows the plan sold in the user's storefront.
```

## 2. App Review Notes（日本語訳・確認用）

**アプリの内容**
短いジャズのフレーズを聴き、楽譜を見て、最大12キーで弾き返す練習アプリです。演奏した音を判定し、正解率とランクを表示します。入力は画面の鍵盤、マイク、MIDIキーボードから選べます。

**ログイン**
1. 「アカウント」タブで「ログイン」を押す。
2. 審査用のメールアドレスを入力し、下のボタンを押す。このアカウントではパスワード欄が表示される。
3. パスワードを入力してログインする。

一般の利用者は、メールで届くワンタイムコードでログインします。審査用アカウントは未契約です。

**タブ**
- 「ライブラリ」と「アカウント」は全員に表示。
- 「レッスン」は、App Storeの国が日本で、アプリの言語が日本語のときに表示。レッスン契約中の人には、地域を問わず表示。

**無料で使える範囲（ログイン不要）**
- 「Major 7th フレーズ1」は、12キーすべてを無料で練習できる。
- ほかのフレーズも、お手本の試聴と楽譜の表示ができる。

**購入画面**
- ログイン後、ライブラリで鍵の付いたフレーズを押し、「プランを見る」を押す。
- 「アカウント」→「課金」→「サブスクリプション」からも開ける。
- 新規に販売する商品は、日本では「ライブラリ＋レッスン」、日本以外では「ライブラリ（月額）」の1つだけ。

**マイク**
入力方式でマイクを選んだときだけ許可を求めます。拒否しても、画面の鍵盤とMIDIは使えます。

**アカウント削除**
「アカウント」→「アカウント操作」→「退会（アカウント削除）」。契約期間が残っている場合は、解約と期間終了を待つよう案内します。

**このバージョンの変更**
- フレーズライブラリを追加。
- ログインせずに試せるように変更。
- タブを「ライブラリ」「アカウント」と、対象者向けの「レッスン」に変更。以前の「トップ」「サバイバル」タブは廃止。
- 購入画面に、利用者のストアの国で販売しているプランを表示。

---

## 3. サブスクリプション審査メモ（英語・貼り付け用）

### ライブラリ（`jp.jazzify.premium.monthly`）

```
Name: Library (Monthly)
Duration: 1 month, auto-renewing
Sold to new subscribers: all storefronts except Japan
Free trial: none

Includes:
- Practice for phrases in every category
- 12 keys and 4 tempos
- Performance scoring and high scores
- Phrase downloads for offline practice

Free without a subscription:
- Practice for Major 7th Phrase 1 in all 12 keys
- Listening examples and scores

How to open the purchase screen:
Sign in, open the Library tab, tap a phrase with a lock icon, then tap "View plans".
Alternative path: Account tab > Billing > Subscriptions.
```

### ライブラリ＋レッスン（`jp.jazzify.coaching.monthly`）

```
Name: Library + Lesson
Duration: 1 month, auto-renewing
Sold to new subscribers: Japan storefront only
Free trial: 7 days for eligible first-time subscribers

Includes:
- Everything in Library
- A personalized practice plan
- Messaging with an instructor
- All lesson slides

Free without a subscription:
- One trial practice day
- Selected lesson slides marked as free previews

How to open the purchase screen:
Use the Japan storefront and sign in. In the Library tab, tap a phrase with a lock icon, then tap "View plans".
Alternative path: Account tab > Billing > Subscriptions.
When the app language is Japanese, the Lessons tab also leads to this plan.
```

年額の `jp.jazzify.premium.yearly` は、アプリで新規販売していません。既存の契約者がいるため、商品は残します。

---

## 4. App Store 説明文

### 日本語

```
ジャズのフレーズを聴いて、見て、12キーで弾けるまで練習できるアプリです。

お手本を聴いたら、同じフレーズを弾き返す。演奏はその場で判定され、正解率とランクが表示されます。ピアノ、ギター、サックス、フルートなど、いつもの楽器で練習できます。

【フレーズライブラリ】
・II-V-I、Major 7th、ドミナントモーションなど20カテゴリ
・12キー、4つのテンポ（BPM 120 / 160 / 200 / 240）
・お手本の試聴と楽譜の表示
・演奏の採点とハイスコア
・フレーズをダウンロードして、オフラインでも練習

【入力方法】
・マイク: 楽器の音をそのまま認識
・MIDIキーボード
・画面の鍵盤

【レッスン】
・あなたに合わせた練習プラン
・講師へのメッセージ相談
・スライド教材と実践課題
レッスンは日本のApp Storeで提供しています。

【無料で試せる内容】
・Major 7th フレーズ1の練習（12キー）
・お手本の試聴と楽譜の表示
・レッスンの体験1日分
最初のフレーズは、ログインせずに練習できます。

【サブスクリプションについて】
・プラン名: ライブラリ＋レッスン
・期間: 1か月（自動更新）
・ライブラリの全機能とレッスンを利用できます。
・初めて申し込む対象の方は、7日間無料で利用できます。
・価格は、アプリ内の購入画面に表示されます。
・料金は、購入の確定時または無料期間の終了時にApple Accountへ請求されます。
・現在の期間が終わる24時間前までに解約しない限り、自動で更新されます。
・管理と解約は、App Storeのアカウント設定から行えます。

利用規約: https://jazzify.jp/terms/ios
プライバシーポリシー: https://jazzify.jp/privacy/ios
```

### English

```
Listen to a jazz phrase, read it, and practice until you can play it in all 12 keys.

Hear the example, then play it back. Jazzify checks your notes as you play and shows your accuracy and rank. Practice on your own instrument, including piano, guitar, saxophone, and flute.

PHRASE LIBRARY
- 20 categories, including II-V-I, Major 7th, and dominant motion
- 12 keys and 4 tempos (120, 160, 200, and 240 BPM)
- Listening examples and scores
- Performance scoring and high scores
- Phrase downloads for offline practice

WAYS TO PLAY
- Microphone: play your own instrument
- MIDI keyboard
- On-screen keyboard

FREE TO TRY
- Practice Major 7th Phrase 1 in 12 keys
- Listen to examples and view scores
You can practice the first phrase without signing in.

SUBSCRIPTION
- Plan: Library (Monthly)
- Length: 1 month, auto-renewing
- Includes practice for the phrases in every category.
- The price is shown on the purchase screen in the app.
- Payment is charged to your Apple Account when you confirm the purchase.
- The subscription renews automatically unless canceled at least 24 hours before the end of the current period.
- You can manage or cancel it in your App Store account settings.
- In Japan, the available plan is Library + Lesson.

Terms of Use: https://jazzify.jp/terms/ios
Privacy Policy: https://jazzify.jp/privacy/ios
```

ドイツ語、フランス語、イタリア語、韓国語、スペイン語、繁体字中国語の説明文を登録している場合は、英語版をもとに差し替えます。

---

## 5. このバージョンの新機能

### 日本語

```
・フレーズライブラリを追加しました。お手本を聴いて、12キー・4つのテンポで練習できます。
・演奏の採点、ハイスコア、ダウンロードに対応しました。
・最初のフレーズは、ログインせずに試せます。
・画面下のタブを整理しました。
```

### English

```
- New Phrase Library: listen to examples and practice in 12 keys and 4 tempos.
- Added performance scoring, high scores, and downloads.
- Try the first phrase without signing in.
- Simplified the tabs at the bottom of the screen.
```

---

## 6. その他の審査情報（英語・質問されたとき用）

```
EXTERNAL SERVICES
- Supabase: sign-in, profile and progress data, and server-side processing
- Apple In-App Purchase (StoreKit 2): subscriptions
- Netlify and a CDN: phrase catalog, audio, and score files

REGIONAL DIFFERENCES
The plan sold to new subscribers depends on the App Store storefront. Lessons are offered in Japan. The Phrase Library is available in every storefront.

LANGUAGES
The app supports Japanese, English, German, French, Italian, Korean, Spanish, and Traditional Chinese. Phrase Library screens are shown in Japanese or English.

PURCHASES
Purchases made in the app use Apple In-App Purchase. Users who subscribed on the web can sign in and use their existing access.

REGULATED INDUSTRIES
The app does not provide services in a regulated industry.
```

---

## 7. 画面収録とスクリーンショット

### 画面収録（実機・英語表示・日本以外のストア）

長い演奏は途中を省き、結果画面まで映します。

**01_library_without_sign_in**
1. ログアウトした状態でアプリを開く。
2. Libraryタブで「Try Major 7th Phrase 1」を押す。
3. 入力方式で「Touch」を選んで開始する。
4. お手本のあとに弾き返し、結果画面を映す。
5. 別のフレーズで、試聴と楽譜を開く。

**02_microphone**
1. マイクの許可を求める前の状態から始める。
2. Major 7th のフレーズ1を開き、「Microphone」を選ぶ。
3. 許可ダイアログを映し、許可する。
4. 楽器を弾き、判定と結果画面を映す。

**03_midi**
1. MIDIキーボードを接続する。
2. 同じフレーズで「MIDI」を選び、機器名を映す。
3. 演奏し、判定と結果画面を映す。

**04_subscription_and_account_deletion**
1. 審査用アカウントでログインする。
2. 鍵の付いたフレーズを押し、「View plans」を押す。
3. プラン名、価格、期間、規約リンク、Restore Purchases を映す。
4. 購入ボタンを押し、AppleのIn-App Purchaseシートを映して閉じる。
5. Accountタブの「Subscriptions」から、同じ画面が開くことを映す。
6. 「Delete Account」を押し、確認画面を映す。

日本向け商品を説明する場合は、日本のストアと日本語表示で、「レッスン」タブから購入画面までを別に収録します。

### スクリーンショット

以前のトップ、Daily Challenge、サバイバルの画面は使いません。

| 順番 | 映す画面 | 日本語 | English |
|---|---|---|---|
| 1 | フレーズを弾き返している画面 | 聴いて、弾き返す | Hear it. Play it back. |
| 2 | ライブラリの一覧 | 20カテゴリのジャズフレーズ | Jazz phrases in 20 categories |
| 3 | キーとテンポの設定 | 12キーで弾けるまで | Practice in all 12 keys |
| 4 | マイク入力の設定 | いつもの楽器で練習 | Play your own instrument |
| 5 | 結果画面 | 正解率とランクを確認 | See your accuracy and rank |
| 6（日本のみ） | レッスンの練習プラン | 今日の練習が届く | 使用しない |
