# Webの上位プランとLemon契約の切替設計

2026年12月21日、対象は master 9788f9fe5。運用担当者が共有した本番情報に基づく設計。以下の実施結果は未確認。顧客ID・契約IDの対応表はGitに保存しない。

## 1. 新規申込を独立して復旧する

`20261221023546_allow_coaching_plan_checkout_intents.sql` だけを先行する。既存の premium、coaching、bundle を許可したまま coaching_plan を追加する。既存契約やStripeの商品を変更しない。

1. 認証済みSupabase CLIで接続先と migration list を確認し、db push --dry-run で対象がこの1件のみであることを確認する。他の未適用分をまとめて流さない。別担当が先に直した場合は実際の制約定義と履歴を照合する。
2. 適用後、以下のSQLで実テーブルの制約と同じ条件を一時テーブル上で検証する。実顧客・決済・本番テーブルへの書込みは不要。
3. テスト環境のFree会員でWebPaywallModalとCoachingInfoPageの両方を通す。JPY 9,960円、USD 59.99ドル、いずれも月額1商品。初回のみ7日無料、使用済みは即時開始。Stripeのlookup key、通貨、単価、間隔、USD税込設定、対象商品の税区分を照合。契約後は同じStripe契約IDでPremiumとCoachingの両方が有効になることを確認する。既存Apple契約には409を維持。

```sql
begin;
select convalidated, pg_get_constraintdef(oid)
from pg_constraint
where conrelid = 'public.checkout_intents'::regclass
  and conname = 'checkout_intents_product_kind_check';

create temporary table probe_intents
  (like public.checkout_intents including defaults including constraints)
  on commit drop;

insert into probe_intents (user_id, provider, product_kind, plan_code, price_lookup_key)
select gen_random_uuid(), 'stripe', kind, 'probe', 'probe'
from unnest(array['premium','coaching','bundle','coaching_plan']) as kinds(kind);

do $$
declare failed_check text;
begin
  insert into probe_intents (user_id, provider, product_kind, plan_code, price_lookup_key)
  values (gen_random_uuid(), 'stripe', 'invalid', 'probe', 'probe');
  raise exception 'invalid kind accepted';
exception when check_violation then
  get stacked diagnostics failed_check = constraint_name;
  if failed_check is distinct from 'checkout_intents_product_kind_check' then raise; end if;
end $$;
rollback;
```

既に新種別の行がある状態で制約を旧定義に戻さない。不具合時は新規受付だけを止め、既存の購読管理は維持する。

## 2. 12月26日UTCの初回更新前に契約を照合する

| 対象 | 照合する根拠 | 切替条件 |
|---|---|---|
| 国内月額4名、12/26、12/29、1/6、1/7 UTC | 手動作成したStripe Standard契約と旧契約、12/16の解約確認 | Lemonの更新停止、支払済み期限とStripe trial_endの秒単位一致、支払い方法、金額を再確認したものから切替 |
| 国内年額1名、2027/7/11 UTC | 同上。年額と月額を混同しない | 年額・旧価格・更新日時を維持して先に切替。7月まで待たない |
| 海外月額1名、2027/1/12 15:00 UTC | Migration Hubの結果、旧契約の実状態、移行先Stripe契約、サポート回答 | 旧更新停止を確認できれば切替。未確認中は要対応として管理し、自動で旧契約を再開・再解約しない |

両顧客IDの存在、metadata.source、商品メタデータ、trialing のいずれも単独では移行の証明にしない。サポートからの返信待ちでも、旧サービスで更新停止を確認できれば判断できる。逆にDB表示だけで停止済みと判定しない。旧契約で更新が有効ならDBを切り替えても二重請求を防げない。海外分は12月中に再照合し、両方更新予定なら担当者に即時通知して片方の更新停止を確認する。

### 記録と照合

- 非公開の移行対応表に user_id、旧storeと契約ID、新Stripeアカウント・顧客・契約ID、環境、移行方式、旧支払済み期限、更新停止の確認日時、検証状態、切替日時を保存。旧契約と新契約をそれぞれ一意にし、一般ユーザーからの読み書きを拒否。権限判定の正本は引き続き subscriptions.entitlement_state。
- 国内は運用記録から対応表を作成。海外は署名検証した subscription_migrated の meta.migration または公式マッピングレポートを利用。テスト通知・ID欠落・別アカウントは反映しない。過去の受信有無に依存しない。
- Stripeから最新契約を取得し、環境、顧客ID、metadata.user_id、商品、数量、金額、通貨、間隔、割引、次回請求日時、解約予約、重複契約を突合。lookup_key が空なら対応表で確認済みの商品・契約に限定して既存の価格判定を使う。差異・読取失敗は書込みを止めて個別確認。
- まず読取専用で6件の差分を確認。検証済みの最初の1件を反映後、権限・解約・次回請求表示を照合してから残りを反映する。再実行しても契約作成・請求・trial_end変更を行わない。

### 切替とWebhook

1. 照合済み国内契約は初回請求前からStripeで管理する。移行用trialing中は旧支払済み期間のPremiumを維持。無料体験の利用履歴や開始日を移行待ちのtrial_startで変更しない。現在の stripeBilling.ts の trialUsed、profiles.stripe_trial_start 更新と createCheckoutSession.ts の判定を両方確認する。コーチング即時変更は従来どおり有料月額の開始後のみ。
2. Lemon・Stripe双方の書込みで同じユーザー行をロックするDB関数を使う。外部APIはロック前に取得し、書込み時に元の契約ID・更新版・対応表・現プロバイダーを再確認する。競合時は最新状態を再取得。subscriptions、profilesの派生値、移行状態、監査記録を同一トランザクションで更新する。Appleや別のStripe契約を上書きしない。既存の両Webhookの事前SELECTだけでは同時到着を防げない。
3. 引継ぎ済み旧契約の失効・更新・返金通知は旧履歴にのみ残す。新契約が後日失効しても旧契約の再有効化はしない。移行待ちに旧失効が先着したら、対応するStripe契約をその場で再照合する。新契約の有効性を確認できれば切替。取得失敗は再試行可能な失敗として記録し、旧支払済み期間を短縮しない。期限を過ぎた未解決分は即時通知し、無期限付与を避ける。
4. 新契約の初回決済失敗時は既存の支払失敗ポリシーを使う。移行用trialingの途中でStripe契約が即時終了しても、正当な旧支払済み期限までは権限を守る。満了時に期限を再評価する。返金・不正・利用停止は別途確認。
5. stripeWebhook.ts の ignored の重複排除は維持。過去イベントを削除・一括再送せず、移行対応表に限定した管理用再同期で最新状態を取得する。元イベントID、原因、変更前後、結果を別途記録。処理中の競合は再試行し、対象外の契約は変更しない。

### 利用者の操作と表示

- 対応登録済みの旧契約は billing-status の can_resume を無効化し、Lemon再開API・プラン変更・旧ポータルへの操作リンク・予約処理も制限。請求履歴は維持。新規Checkoutで別契約が作れないようAPIでも判定。
- 移行中も次回更新停止の手段を確保する。国内はStripeで期間末解約でき、初回課金を止められることを確認。海外で両方が更新可能な場合は双方の停止結果を追跡し、片方だけの成功を「解約完了」と表示しない。
- 次回請求はStripeの請求プレビューを契約変更時に取得し、通貨、最小単位の金額、対象期間、取得日時を保存。USDはセント、JPYは円。割引・残高・税・予約変更を反映。変更時に古い値を無効化。未取得なら金額を隠す。billingStatusLogic.ts と billingStatusClient.ts の双方で、明示的な null を定価で補わない。0円と不明を区別し、旧クライアントの欠落フィールドは別扱い。画面ごとの外部API呼出しやポーリングは追加しない。

### 実装と公開の順序

| 順番 | 作業 | 次に進む条件 |
|---|---|---|
| 1 | 対応表、権限更新用DB関数、監査、読取専用の照合コマンドを追加 | 対応表が空なら現行動作を維持。非管理者は登録・変更不可 |
| 2 | stripeBilling、stripeWebhook、lemonsqueezyWebhook、Lemon操作API、予約処理を更新 | 同時到着とAPI再試行を含むテストが通る |
| 3 | billing-status、billingStatusClient、AccountModal を公開 | 契約金額不明時に定価が出ず、移行中も次回更新を止められる |
| 4 | 旧処理が実行中でないことを確認し、6件の対応を登録。最新状態で再照合して検証済みの契約だけ切替 | 12月25日UTCまでに国内5件の照合結果と未解決項目を記録。海外の更新停止確認を別途追跡 |

Lemon操作は外部API呼び出し前に対象契約の操作権を確保し、実行中の契約は切替を保留する。lemonsqueezyResumeSubscription の予約解除分岐も対象。lemonsqueezyApplyPendingPlanChanges と解約処理では、取得時の provider 絞り込みだけでは足りない。更新にも user_id、provider、旧契約ID、予約の版を条件に指定し、0件更新時は最新状態を再取得する。既に発行済みの外部ポータル等から旧契約が再開された場合は、権限を巻き戻さず重複更新の危険として通知する。

## 3. 即時変更と表示

- CoachingInfoPage.tsx から即時変更時のクーポン案内と旧追加商品の割引表示を除く。新規Checkoutだけで使える割引は分離し、表示済み割引を適用できない場合は定価決済に自動で進めない。
- 変更前にStripeで差額を見積もり、本日の請求額・次回更新日と金額を確認してから確定。同一の日割り基準時刻を使い、見積期限切れ・契約変更時は再確認。サーバーで対象ユーザーと契約を再検証し、同じ操作の再試行には同じ冪等キーを使う。
- Stripe成功後にDBが失敗した場合や mirror が ignored の場合は同期保留として扱う。再課金を案内せず、Webhookまたは管理用再同期で解消する。決済結果不明時も先にStripeを照合。
- 単一上位プランから月額への予約はコーチング側の取消操作に一本化。年額から月額への通常変更は残す。stripeResumeSubscription.ts の監査区分、membershipDisplay.ts の月額ラベルも修正。

## 完了判定

- 両方向の通知順、同時到着、重複、過去ignored、期限後の遅延Lemon、初回決済失敗、期間途中の解約をテスト。Stripe有効なら最終権限はPremium。移行対象外・Apple・別Stripe契約は不変。
- 国内5件は旧更新停止、新契約の次回日と金額、解約方法、Premium継続を顧客ごとに記録。海外1件は旧更新停止の確認まで独立管理。初回更新後に支払結果と権限を照合。
- 不一致時は残りの切替を止め、旧契約の再開やStripe契約の再作成をせず、実契約を再照合してDBを補正する。

[移行完了通知](https://docs.lemonsqueezy.com/help/webhooks/example-payloads) · [移行結果の照合](https://docs.lemonsqueezy.com/migration/guide/subscriptions) · [StripeのWebhook](https://docs.stripe.com/webhooks) · [日割り見積もり](https://docs.stripe.com/api/invoices/create_preview)
