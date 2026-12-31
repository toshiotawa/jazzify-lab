import type { AppLocale } from '@/i18n/locales';

export interface TermsArticle {
  id: string;
  title: string;
  paragraphs: string[];
  points?: string[];
}

export type TermsLocale = AppLocale;

export type TermsVariant = 'web' | 'ios';

export interface TermsCopy {
  articles: TermsArticle[];
  highlights: string[];
  lastUpdated: string;
  summaryHeading: string;
  detailLinkLabel: string;
}

const webTermsJa: TermsArticle[] = [
  {
    id: 'application',
    title: '第1条（適用）',
    paragraphs: [
      '本規約は、本サービスの利用に関する当社と利用者との間の一切の関係に適用されます。',
      '当社が本サービス上で掲載するルール、ガイドライン、注意事項等は、本規約の一部を構成するものとします。',
      '本サービスに関する個人情報の取扱いについては、別途定めるプライバシーポリシーによるものとします。',
    ],
  },
  {
    id: 'definitions',
    title: '第2条（定義）',
    paragraphs: ['本規約における用語の定義は次のとおりとします。'],
    points: [
      '「利用者」とは、本サービスを閲覧、登録又は利用するすべての者をいいます。',
      '「会員」とは、当社所定の方法で利用登録を行い、当社がこれを承認した者をいいます。',
      '「ライブラリプラン」とは、本サービスにおいて当社が有料で提供する基本有料プランをいい、「ライブラリ＋レッスンプラン」とは、ライブラリプランの機能に加え個別レッスン機能を提供する上位プランをいいます。',
      '「コンテンツ」とは、本サービス上で提供されるテキスト、音声、画像、動画、譜面、データ、教材、判定結果その他一切の情報をいいます。',
    ],
  },
  {
    id: 'registration',
    title: '第3条（利用登録）',
    paragraphs: [
      '利用登録を希望する者は、当社所定の方法により登録を申請するものとします。',
      '当社は、次の各号のいずれかに該当すると判断した場合、登録を拒否し、又は承認後に登録を取り消すことがあります。',
    ],
    points: [
      '虚偽の情報を届け出た場合',
      '過去に本規約違反等により利用停止その他の措置を受けたことがある場合',
      '未成年者が法定代理人の同意を得ていない場合',
      'その他、当社が不適切と判断した場合',
    ],
  },
  {
    id: 'account',
    title: '第4条（アカウント管理）',
    paragraphs: [
      '会員は、自己の責任においてアカウント情報を管理し、第三者に利用させ、貸与し、譲渡し、又は名義変更してはなりません。',
      'アカウント情報の管理不十分、使用上の過誤又は第三者の使用により生じた損害について、当社は当社に故意又は重過失がある場合を除き責任を負いません。',
    ],
  },
  {
    id: 'service',
    title: '第5条（本サービスの内容）',
    paragraphs: [
      '当社は、ジャズ学習支援を目的として、教材、音源、演奏支援機能、判定機能、進捗管理機能その他これに関連するサービスを提供します。',
      '当社は、サービス改善、保守、法令対応その他必要がある場合、本サービスの全部又は一部を変更、追加、停止又は終了することがあります。',
    ],
  },
  {
    id: 'fees',
    title: '第6条（利用料金）',
    paragraphs: [
      '本サービスの新規受付対象の有料プランは「ライブラリプラン」および上位プランの「ライブラリ＋レッスンプラン」とします。利用料金は、ライブラリプランが月額2,980円（税込）または$12.99/月、ライブラリ＋レッスンプランが月額5,980円（税込）とします（既存のStripe月額ライブラリ会員から上位プランへ即時アップグレードする場合は残期間分の差額を日割り請求します）。なお、年額プラン（34,800円（税込）または$99.99/年）は新規受付を終了しており、既存契約者のみ解約または月額プランへ変更するまで現行条件で継続されます。新規のお申込みは、日本国内ではライブラリ＋レッスンプラン、日本国外ではライブラリプランのみ受け付けます。',
      '当社所定の条件に該当する利用者には、無料プラン（Free会員）からのライブラリ＋レッスンプラン初回申込時に限り、7日間の無料トライアル期間（以下「トライアル」といいます。）を付与することがあります。ライブラリプラン単体への新規申込、既存ライブラリプラン会員からのアップグレード、又は過去に無料トライアルを利用済みの場合はトライアルの対象外となり、その他所定の条件により対象外となる場合があります。',
      '利用料金は、申込画面、決済画面又は当社が別途表示する方法により明示します。',
      '当社は、必要に応じて利用料金を変更することがあります。この場合、変更後の料金の適用時期及び内容を事前に合理的な方法で周知します。',
    ],
  },
  {
    id: 'payment',
    title: '第7条（支払方法、更新、解約）',
    paragraphs: [
      '有料プラン（ライブラリプランおよびライブラリ＋レッスンプラン。以下同じ。）の支払は、Stripe、Lemon Squeezyその他当社指定の決済事業者を通じて行うものとします。',
      'トライアルが付与された場合、トライアル終了日の翌日に初回の利用料金が課金され、その後は申込み時に選択したプラン（月額プランは1か月単位、年額プランは1年単位）で自動更新されます。トライアル期間中に当社所定の方法で解約手続を完了した場合、料金は発生しません。',
      'トライアルが付与されない場合、利用者が申込みを完了した日を起算日として、申込み時に選択したプラン（月額プランは1か月単位、年額プランは1年単位）で自動更新され、初回の利用料金が課金されます。',
      '利用者が次回更新日前までに当社所定の方法で解約手続を完了しない限り、同一条件で自動更新されます。',
      '解約後も、既に支払済みの利用期間の満了までは契約中の有料プランを利用できます。',
      '法令上必要な場合を除き、支払済みの利用料金は返金しません。',
      '決済、請求、返金、解約その他販売条件の詳細は、当社の特定商取引法に基づく表記及び決済画面の表示によるものとします。',
    ],
  },
  {
    id: 'prohibited',
    title: '第8条（禁止事項）',
    paragraphs: ['利用者は、本サービスの利用にあたり、次の各号に該当する行為をしてはなりません。'],
    points: [
      '法令又は公序良俗に違反する行為',
      '当社又は第三者の知的財産権、名誉、信用、プライバシーその他の権利利益を侵害する行為',
      '本サービスの運営を妨害し、又はそのおそれのある行為',
      '不正アクセス、リバースエンジニアリング、ソースコード解析、脆弱性探索、過度な負荷を与える行為',
      'アカウントの譲渡、貸与、共有、なりすまし',
      '本サービス又はコンテンツの無断複製、転載、再配布、販売',
      '不正な目的で本サービスを利用する行為',
      'その他、当社が不適切と判断する行為',
    ],
  },
  {
    id: 'streaming',
    title: '第9条（配信・録画等の利用）',
    paragraphs: [
      '当社は、利用者が本サービスの画面を、実況配信、動画投稿、録画配信その他これに類する方法（以下「配信等」といいます）で利用することを、原則として許諾します。有料プランのコンテンツを含む配信等も、本条に定める条件の範囲内で行うことができます。',
      '利用者は、配信等を行うにあたり、次の各号を遵守するものとします。',
      '当社は、本サービスの運営上必要がある場合、本規約の変更、コンテンツの変更その他の理由により、特定の配信等を制限し、又は禁止することがあります。この場合、合理的な方法により周知します。',
      '配信等に関するお問い合わせは、第16条のお問い合わせ先までご連絡ください。',
    ],
    points: [
      '利用者本人のアカウントを使用すること（アカウントの共有、貸与、なりすましは禁止）',
      '本サービス又はコンテンツの無断複製、転載、再配布、販売を目的としないこと',
      '当社又は第三者の権利を侵害しないこと',
      '本規約に定める禁止事項に該当する行為をしないこと',
    ],
  },
  {
    id: 'intellectual',
    title: '第10条（知的財産権）',
    paragraphs: [
      '本サービス及びコンテンツに関する著作権、商標権その他の知的財産権は、当社又は正当な権利者に帰属します。利用者は、当社が明示的に許諾した場合を除き、これらを利用することはできません。',
    ],
  },
  {
    id: 'suspension',
    title: '第11条（利用停止等）',
    paragraphs: [
      '当社は、利用者が本規約に違反した場合又は本サービスの運営上必要がある場合、事前の通知なく、当該利用者による本サービスの利用を制限し、アカウントを停止し、又は削除することができます。',
    ],
  },
  {
    id: 'disclaimer',
    title: '第12条（免責）',
    paragraphs: [
      '当社は、本サービスが利用者の特定の目的に適合すること、期待する機能、正確性、有用性又は継続性を有することを保証しません。',
      '当社は、本サービスの利用又は利用不能により利用者に生じた損害について、当社に故意又は重過失がある場合を除き責任を負いません。',
      '当社が利用者に対して損害賠償責任を負う場合であっても、当社の軽過失による責任は、当該損害発生月の直前1か月間に当該利用者が当社に支払った利用料金の総額を上限とします。ただし、消費者契約法その他法令によりこの制限が認められない場合はこの限りではありません。',
    ],
  },
  {
    id: 'withdrawal',
    title: '第13条（退会）',
    paragraphs: [
      '会員は、当社所定の方法により退会することができます。',
      'なお、有料プラン（ライブラリプランおよびライブラリ＋レッスンプラン）の解約とアカウント退会は別途手続が必要となる場合があります。',
    ],
  },
  {
    id: 'changes',
    title: '第14条（規約の変更）',
    paragraphs: [
      '当社は、必要がある場合、本規約を変更することがあります。重要な変更がある場合は、本サービス上で周知その他適切な方法により通知します。',
    ],
  },
  {
    id: 'jurisdiction',
    title: '第15条（準拠法・合意管轄）',
    paragraphs: [
      '本規約は日本法に準拠し、本サービスに関して当社と利用者との間に生じる一切の紛争については、訴額に応じて東京地方裁判所又は東京簡易裁判所を第一審の専属的合意管轄裁判所とします。',
    ],
  },
  {
    id: 'contact',
    title: '第16条（お問い合わせ）',
    paragraphs: [
      '本規約に関するお問い合わせ先は、以下のとおりです。',
      '合同会社KindWords',
      'メールアドレス：toshiotawa@me.com',
    ],
  },
];

const webTermsEn: TermsArticle[] = [
  {
    id: 'application',
    title: 'Article 1 (Scope)',
    paragraphs: [
      'These Terms apply to all relationships between the Company and users regarding use of the Service.',
      'Rules, guidelines, notices, and similar materials posted by the Company on the Service form part of these Terms.',
      'Handling of personal information related to the Service is governed by the Privacy Policy provided separately.',
    ],
  },
  {
    id: 'definitions',
    title: 'Article 2 (Definitions)',
    paragraphs: ['Terms used in these Terms are defined as follows.'],
    points: [
      '“User” means any person who views, registers for, or uses the Service.',
      '“Member” means a person who completes registration in the manner prescribed by the Company and is approved by the Company.',
      '“Library Plan” means the base paid plan offered by the Company through the Service, and “Library + Lesson Plan” means the higher-tier paid plan combining Library features with personal lesson.',
      '“Content” means all information provided on the Service, including text, audio, images, video, scores, data, teaching materials, and evaluation results.',
    ],
  },
  {
    id: 'registration',
    title: 'Article 3 (Registration)',
    paragraphs: [
      'Persons wishing to register shall apply in the manner prescribed by the Company.',
      'The Company may refuse registration or cancel registration after approval if it determines that any of the following applies.',
    ],
    points: [
      'False information was submitted.',
      'The person has previously been subject to suspension or other measures due to a breach of these Terms.',
      'The person is a minor and has not obtained the consent of a legal guardian.',
      'The Company otherwise deems registration inappropriate.',
    ],
  },
  {
    id: 'account',
    title: 'Article 4 (Account Management)',
    paragraphs: [
      'Members shall manage their account information at their own responsibility and shall not allow third parties to use, lend, transfer, or change the name of their account.',
      'The Company shall not be liable for damages arising from inadequate management of account information, errors in use, or use by third parties, except in cases of willful misconduct or gross negligence on the part of the Company.',
    ],
  },
  {
    id: 'service',
    title: 'Article 5 (Service Content)',
    paragraphs: [
      'The Company provides services for jazz learning support, including teaching materials, audio, performance support, evaluation, progress management, and related features.',
      'The Company may change, add to, suspend, or discontinue all or part of the Service when necessary for improvement, maintenance, legal compliance, or other reasons.',
    ],
  },
  {
    id: 'fees',
    title: 'Article 6 (Fees)',
    paragraphs: [
      'Paid plans open for new signups are the Library Plan (¥2,980/month tax included or $12.99/month) and the higher-tier Library + Lesson Plan (¥5,980/month tax included), depending on your account billing currency (existing monthly Stripe Library members can upgrade immediately with the prorated difference billed at the time of upgrade). Annual plans (¥34,800/year tax included or $99.99/year) are closed to new signups; existing annual subscribers continue under their current terms until cancelled or switched to monthly. New signups are limited to Library + Lesson in Japan and to Library outside Japan.',
      'Eligible users may be granted a seven-day free trial period (the “Trial”) only upon initial signup for the Library + Lesson Plan from a Free account. Standalone Library signups, upgrades from an existing Library Plan, users who have previously used a free trial, and other ineligible users do not qualify for the Trial.',
      'Fees are displayed on the application screen, checkout screen, or by other means specified by the Company.',
      'The Company may change fees when necessary. In such cases, the Company shall notify users in advance by reasonable means of the effective date and content of the change.',
    ],
  },
  {
    id: 'payment',
    title: 'Article 7 (Payment, Renewal, and Cancellation)',
    paragraphs: [
      'Payment for paid plans (the Library Plan and the Library + Lesson Plan; hereinafter the same) shall be made through Stripe, Lemon Squeezy, or other payment processors designated by the Company.',
      'If a Trial is granted, the first fee is charged on the day after the Trial ends, and the plan renews automatically according to the plan selected at signup (monthly plans renew every month; annual plans renew every year). If the user completes cancellation in the manner prescribed by the Company during the Trial, no fees will be charged.',
      'If no Trial is granted, the paid plan renews automatically from the day the user completes subscription according to the plan selected at signup (monthly plans renew every month; annual plans renew every year), and the first fee is charged accordingly.',
      'Unless the user completes cancellation in the manner prescribed by the Company before the next renewal date, the plan renews under the same conditions.',
      'After cancellation, the user may continue to use the subscribed paid plan until the end of the period already paid for.',
      'Except where required by law, paid fees are non-refundable.',
      'Details of payment, billing, refunds, cancellation, and other sales conditions are as stated in the Company’s Specified Commercial Transactions Act disclosure and on the checkout screen.',
    ],
  },
  {
    id: 'prohibited',
    title: 'Article 8 (Prohibited Conduct)',
    paragraphs: ['Users shall not engage in any of the following when using the Service.'],
    points: [
      'Acts that violate laws or public order and morals.',
      'Acts that infringe the intellectual property rights, reputation, credit, privacy, or other rights or interests of the Company or third parties.',
      'Acts that interfere with or may interfere with operation of the Service.',
      'Unauthorized access, reverse engineering, source code analysis, vulnerability probing, or imposing excessive load.',
      'Transfer, lending, sharing, or impersonation of accounts.',
      'Unauthorized copying, reproduction, redistribution, or sale of the Service or Content.',
      'Use of the Service for unlawful purposes.',
      'Any other conduct the Company deems inappropriate.',
    ],
  },
  {
    id: 'streaming',
    title: 'Article 9 (Streaming and Recording)',
    paragraphs: [
      'The Company generally permits users to use the Service through live streaming, video uploads, recorded broadcasts, and similar methods (collectively, “Streaming”). Streaming that includes paid plan content is also permitted within the scope of this Article.',
      'When engaging in Streaming, users shall comply with each of the following.',
      'If necessary for operation of the Service, the Company may restrict or prohibit specific Streaming due to changes to these Terms, changes to Content, or other reasons. In such cases, the Company will notify users by reasonable means.',
      'For inquiries regarding Streaming, contact the address in Article 16.',
    ],
    points: [
      'Use the user’s own account (sharing, lending, or impersonation of accounts is prohibited).',
      'Do not use Streaming for unauthorized copying, reproduction, redistribution, or sale of the Service or Content.',
      'Do not infringe the rights of the Company or third parties.',
      'Do not engage in conduct prohibited under these Terms.',
    ],
  },
  {
    id: 'intellectual',
    title: 'Article 10 (Intellectual Property)',
    paragraphs: [
      'Copyrights, trademark rights, and other intellectual property rights in the Service and Content belong to the Company or legitimate right holders. Users may not use them except where expressly permitted by the Company.',
    ],
  },
  {
    id: 'suspension',
    title: 'Article 11 (Suspension of Use)',
    paragraphs: [
      'If a user breaches these Terms or if the Company otherwise deems it necessary for operation of the Service, the Company may, without prior notice, restrict the user’s use of the Service, suspend, or delete the account.',
    ],
  },
  {
    id: 'disclaimer',
    title: 'Article 12 (Disclaimer)',
    paragraphs: [
      'The Company does not warrant that the Service will meet a user’s particular purpose or that it will have expected functions, accuracy, usefulness, or continuity.',
      'The Company shall not be liable for damages arising from use or inability to use the Service, except in cases of willful misconduct or gross negligence on the part of the Company.',
      'Even if the Company is liable for damages, liability for slight negligence shall be limited to the total amount of fees paid by the user to the Company in the month immediately preceding the month in which the damage occurred, except where such limitation is not permitted under the Consumer Contract Act or other laws.',
    ],
  },
  {
    id: 'withdrawal',
    title: 'Article 13 (Withdrawal)',
    paragraphs: [
      'Members may withdraw membership in the manner prescribed by the Company.',
      'Cancellation of a paid plan (the Library Plan or the Library + Lesson Plan) and account withdrawal may require separate procedures.',
    ],
  },
  {
    id: 'changes',
    title: 'Article 14 (Changes to the Terms)',
    paragraphs: [
      'The Company may change these Terms when necessary. If there are important changes, the Company will notify users through the Service or by other appropriate means.',
    ],
  },
  {
    id: 'jurisdiction',
    title: 'Article 15 (Governing Law and Jurisdiction)',
    paragraphs: [
      'These Terms are governed by the laws of Japan. All disputes between the Company and users regarding the Service shall be subject to the exclusive jurisdiction of the Tokyo District Court or Tokyo Summary Court in the first instance, depending on the amount in controversy.',
    ],
  },
  {
    id: 'contact',
    title: 'Article 16 (Contact)',
    paragraphs: [
      'For inquiries regarding these Terms, contact:',
      'KindWords LLC (Godo Kaisha KindWords)',
      'Email: toshiotawa@me.com',
    ],
  },
];

const iosTermsJa: TermsArticle[] = [
  {
    id: 'application',
    title: '第1条（適用）',
    paragraphs: [
      '本規約は、本アプリの利用に関する当社と利用者との間の一切の関係に適用されます。',
      '本アプリに関する個人情報の取扱いについては、別途定めるiOS版プライバシーポリシーによるものとします。',
      '本アプリを通じた課金には、Appleが定める利用条件、App Storeのルールその他Appleの定める条件があわせて適用されます。',
    ],
  },
  {
    id: 'definitions',
    title: '第2条（定義）',
    paragraphs: ['本規約における用語の定義は次のとおりとします。'],
    points: [
      '「利用者」とは、本アプリをダウンロード、閲覧又は利用するすべての者をいいます。',
      '「会員」とは、当社所定の方法により利用登録を完了した者をいいます。',
      '「ライブラリプラン」とは、本アプリ内で提供される基本の有料自動更新サブスクリプションをいい、「ライブラリ＋レッスンプラン」とは、ライブラリプランの機能に加え個別レッスン機能を提供する上位の有料自動更新サブスクリプションをいいます。',
      '「コンテンツ」とは、本アプリ上で提供されるテキスト、音声、画像、動画、譜面、データ、教材、判定結果その他一切の情報をいいます。',
    ],
  },
  {
    id: 'registration',
    title: '第3条（利用登録）',
    paragraphs: [
      '利用者は、当社所定の方法によりアカウント登録を行うことができます。',
      '当社は、次の各号のいずれかに該当すると判断した場合、登録を拒否し、又は承認後に登録を取り消すことがあります。',
    ],
    points: [
      '虚偽の情報を届け出た場合',
      '過去に本規約違反等により利用停止その他の措置を受けたことがある場合',
      '未成年者が法定代理人の同意を得ていない場合',
      'その他、当社が不適切と判断した場合',
    ],
  },
  {
    id: 'account',
    title: '第4条（アカウント管理）',
    paragraphs: [
      '利用者は、自己の責任においてアカウント情報を管理するものとします。',
      '利用者は、アカウントを第三者に利用させ、貸与し、譲渡し、又は名義変更してはなりません。',
      'アカウント情報の管理不十分等により生じた損害について、当社は当社に故意又は重過失がある場合を除き責任を負いません。',
    ],
  },
  {
    id: 'service',
    title: '第5条（本アプリの内容）',
    paragraphs: [
      '当社は、ジャズ学習支援を目的として、教材、音源、演奏支援機能、判定機能、進捗管理機能その他これに関連するサービスを提供します。',
      '当社は、サービス改善、保守、法令対応その他必要がある場合、本アプリの全部又は一部を変更、追加、停止又は終了することがあります。',
    ],
  },
  {
    id: 'fees',
    title: '第6条（利用料金）',
    paragraphs: [
      '本アプリで新規受付対象の有料プランは、「ライブラリプラン（月額）」および上位プランである「ライブラリ＋レッスンプラン（月額）」の2種類です（いずれもApp Storeの自動更新サブスクリプション）。なお、年額ライブラリプランは新規受付を終了しており、既存の年額契約者のみ解約または月額プランへの変更まで継続できます。新規のお申込みは、日本国内ではライブラリ＋レッスンプラン、日本国外ではライブラリプランのみ受け付けます。',
      '各有料プランの利用料金は、App Store上で利用者に表示される金額とします。',
      '日本のApp Storeを含め、実際に適用される金額は、利用時点のApp Store上の表示に従います（税込表示がある場合はその表示）。',
      '国又は地域、通貨、税制、Appleによる価格設定上の処理その他の事情により、利用者に表示される価格が異なる場合があります。',
      '7日間の無料トライアル（又はこれに相当する無料お試し期間）は、「ライブラリ＋レッスンプラン」を初回お申し込みの場合に限り対象となります。同一サブスクリプショングループで過去に有料プラン又は無料体験を利用済みの場合は対象外となり、実際の資格判定および内容はAppleの判定ならびに利用時点のApp Store上の表示に従います。',
    ],
  },
  {
    id: 'iap',
    title: '第7条（課金、更新、解約、返金）',
    paragraphs: [
      '有料プラン（ライブラリプランおよびライブラリ＋レッスンプラン。以下同じ。）の購入、請求及び決済は、AppleのIn-App Purchase（アプリ内課金）を通じて行われます。',
      '無料トライアルが付与された場合、トライアル終了後の取扱い（初回課金のタイミング、解約方法等）は、App Storeの表示及びAppleの定める条件に従います。トライアル期間中の解約により料金が発生しない場合があります。',
      '有料プランは、利用者が解約しない限り、App Store上で選択したプラン（月額プランは1か月ごと、既存の年額プランは1年ごと）に従い自動更新されます。',
      '有料プランの管理、解約及び請求方法は、利用者のApple Account又はApp Storeのサブスクリプション管理画面に従うものとします。',
      '本アプリを削除しただけでは、サブスクリプションは解約されません。',
      '返金の可否及び手続はAppleの定める条件及び運用に従うものとし、当社が独自に返金を行えない場合があります。',
      '当社は、Appleから提供される購入確認情報その他必要な情報に基づき、利用権限の付与、継続、停止その他必要な処理を行います。',
    ],
  },
  {
    id: 'prohibited',
    title: '第8条（禁止事項）',
    paragraphs: ['利用者は、本アプリの利用にあたり、次の各号に該当する行為をしてはなりません。'],
    points: [
      '法令又は公序良俗に違反する行為',
      '当社又は第三者の知的財産権、名誉、信用、プライバシーその他の権利利益を侵害する行為',
      '本アプリの運営を妨害し、又はそのおそれのある行為',
      '不正アクセス、リバースエンジニアリング、ソースコード解析、脆弱性探索、過度な負荷を与える行為',
      'アカウントの譲渡、貸与、共有、なりすまし',
      '本アプリ又はコンテンツの無断複製、転載、再配布、販売',
      '不正な目的で本アプリを利用する行為',
      'その他、当社が不適切と判断する行為',
    ],
  },
  {
    id: 'streaming',
    title: '第9条（配信・録画等の利用）',
    paragraphs: [
      '当社は、利用者が本アプリの画面を、実況配信、動画投稿、録画配信その他これに類する方法（以下「配信等」といいます）で利用することを、原則として許諾します。有料プランのコンテンツを含む配信等も、本条に定める条件の範囲内で行うことができます。',
      '利用者は、配信等を行うにあたり、次の各号を遵守するものとします。',
      '当社は、本アプリの運営上必要がある場合、本規約の変更、コンテンツの変更その他の理由により、特定の配信等を制限し、又は禁止することがあります。この場合、合理的な方法により周知します。',
      '配信等に関するお問い合わせは、第16条のお問い合わせ先までご連絡ください。',
    ],
    points: [
      '利用者本人のアカウントを使用すること（アカウントの共有、貸与、なりすましは禁止）',
      '本アプリ又はコンテンツの無断複製、転載、再配布、販売を目的としないこと',
      '当社又は第三者の権利を侵害しないこと',
      '本規約に定める禁止事項に該当する行為をしないこと',
    ],
  },
  {
    id: 'intellectual',
    title: '第10条（知的財産権）',
    paragraphs: [
      '本アプリ及びコンテンツに関する著作権、商標権その他の知的財産権は、当社又は正当な権利者に帰属します。利用者は、当社が明示的に許諾した場合を除き、これらを利用することはできません。',
    ],
  },
  {
    id: 'suspension',
    title: '第11条（利用停止等）',
    paragraphs: [
      '当社は、利用者が本規約に違反した場合又は本アプリの運営上必要がある場合、事前の通知なく、当該利用者による本アプリの利用を制限し、アカウントを停止し、又は削除することができます。',
    ],
  },
  {
    id: 'disclaimer',
    title: '第12条（免責）',
    paragraphs: [
      '当社は、本アプリが利用者の特定の目的に適合すること、期待する機能、正確性、有用性又は継続性を有することを保証しません。',
      '当社は、本アプリの利用又は利用不能により利用者に生じた損害について、当社に故意又は重過失がある場合を除き責任を負いません。',
      '当社が利用者に対して損害賠償責任を負う場合であっても、当社の軽過失による責任は、当該損害発生月の直前1か月間に当該利用者が当社に支払った利用料金相当額を上限とします。ただし、消費者契約法その他法令によりこの制限が認められない場合はこの限りではありません。',
    ],
  },
  {
    id: 'withdrawal',
    title: '第13条（退会）',
    paragraphs: [
      '利用者は、当社所定の方法によりアカウント退会を申請することができます。',
      'なお、アカウント退会とApp Storeサブスクリプションの解約は別手続です。',
      'アクティブなサブスクリプションが存続する場合、当社所定の退会手続を受け付けられないことがあります。その場合、利用者は、あらかじめApp Storeのサブスクリプション設定から解約した後に退会手続を行う必要があります。',
    ],
  },
  {
    id: 'changes',
    title: '第14条（規約の変更）',
    paragraphs: [
      '当社は、必要がある場合、本規約を変更することがあります。重要な変更がある場合は、本アプリ内、当社ウェブサイトその他適切な方法により通知します。',
    ],
  },
  {
    id: 'jurisdiction',
    title: '第15条（準拠法・合意管轄）',
    paragraphs: [
      '本規約は日本法に準拠し、本アプリに関して当社と利用者との間に生じる一切の紛争については、訴額に応じて東京地方裁判所又は東京簡易裁判所を第一審の専属的合意管轄裁判所とします。',
    ],
  },
  {
    id: 'contact',
    title: '第16条（お問い合わせ）',
    paragraphs: [
      '本規約に関するお問い合わせ先は、以下のとおりです。',
      '合同会社KindWords',
      'メールアドレス：toshiotawa@me.com',
    ],
  },
];

const iosTermsEn: TermsArticle[] = [
  {
    id: 'application',
    title: 'Article 1 (Scope)',
    paragraphs: [
      'These Terms apply to all relationships between the Company and users regarding use of the App.',
      'Handling of personal information related to the App is governed by the iOS Privacy Policy provided separately.',
      'Purchases through the App are also subject to Apple’s terms of use, App Store rules, and other conditions set by Apple.',
    ],
  },
  {
    id: 'definitions',
    title: 'Article 2 (Definitions)',
    paragraphs: ['Terms used in these Terms are defined as follows.'],
    points: [
      '“User” means any person who downloads, views, or uses the App.',
      '“Member” means a person who has completed account registration in the manner prescribed by the Company.',
      '“Library Plan” means the base paid auto-renewing subscription offered within the App, and “Library + Lesson Plan” means the higher-tier paid auto-renewing subscription combining Library features with personal lesson.',
      '“Content” means all information provided in the App, including text, audio, images, video, scores, data, teaching materials, and evaluation results.',
    ],
  },
  {
    id: 'registration',
    title: 'Article 3 (Registration)',
    paragraphs: [
      'Users may register an account in the manner prescribed by the Company.',
      'The Company may refuse registration or cancel registration after approval if it determines that any of the following applies.',
    ],
    points: [
      'False information was submitted.',
      'The person has previously been subject to suspension or other measures due to a breach of these Terms.',
      'The person is a minor and has not obtained the consent of a legal guardian.',
      'The Company otherwise deems registration inappropriate.',
    ],
  },
  {
    id: 'account',
    title: 'Article 4 (Account Management)',
    paragraphs: [
      'Users shall manage their account information at their own responsibility.',
      'Users shall not allow third parties to use, lend, transfer, or change the name of their account.',
      'The Company shall not be liable for damages arising from inadequate management of account information or similar causes, except in cases of willful misconduct or gross negligence on the part of the Company.',
    ],
  },
  {
    id: 'service',
    title: 'Article 5 (App Content)',
    paragraphs: [
      'The Company provides services for jazz learning support, including teaching materials, audio, performance support, evaluation, progress management, and related features.',
      'The Company may change, add to, suspend, or discontinue all or part of the App when necessary for improvement, maintenance, legal compliance, or other reasons.',
    ],
  },
  {
    id: 'fees',
    title: 'Article 6 (Fees)',
    paragraphs: [
      'Paid plans open for new signups in the App are the Library Plan (monthly) and the higher-tier Library + Lesson Plan (monthly), both offered as auto-renewing App Store subscriptions. The annual Library Plan is closed to new signups; only existing annual subscribers may continue it or switch to a monthly plan. New signups are limited to Library + Lesson in Japan and to Library outside Japan.',
      'The fee for each paid plan is the amount displayed to the user on the App Store.',
      'The amount charged follows the App Store display at the time of purchase (including tax where shown).',
      'The price displayed may differ depending on country or region, currency, tax rules, Apple’s pricing, or other factors.',
      'A seven-day free trial (or equivalent introductory offer) is available only for eligible first-time signups to the Library + Lesson Plan. Users who have previously used a paid plan or free trial in the same subscription group are not eligible. Eligibility and offer terms follow Apple’s determination and the App Store display at the time of purchase.',
    ],
  },
  {
    id: 'iap',
    title: 'Article 7 (Billing, Renewal, Cancellation, and Refunds)',
    paragraphs: [
      'Purchase, billing, and payment for paid plans (the Library Plan and the Library + Lesson Plan; hereinafter the same) are made through Apple In-App Purchase.',
      'If a free trial is offered, timing of the first charge, cancellation, and other conditions follow the App Store display and Apple’s terms. Cancelling during the trial may result in no charge, as described by Apple.',
      'Paid plans automatically renew according to the plan selected on the App Store (monthly plans renew every month; existing annual plans renew every year) unless the user cancels.',
      'Management, cancellation, and billing methods for paid plans follow the user’s Apple Account or App Store subscription settings.',
      'Deleting the App alone does not cancel the subscription.',
      'Whether a refund is available and the procedure follow Apple’s terms and operations; the Company may be unable to issue refunds on its own.',
      'The Company grants, continues, suspends, or otherwise processes entitlements based on purchase confirmation and other information provided by Apple.',
    ],
  },
  {
    id: 'prohibited',
    title: 'Article 8 (Prohibited Conduct)',
    paragraphs: ['Users shall not engage in any of the following when using the App.'],
    points: [
      'Acts that violate laws or public order and morals.',
      'Acts that infringe the intellectual property rights, reputation, credit, privacy, or other rights or interests of the Company or third parties.',
      'Acts that interfere with or may interfere with operation of the App.',
      'Unauthorized access, reverse engineering, source code analysis, vulnerability probing, or imposing excessive load.',
      'Transfer, lending, sharing, or impersonation of accounts.',
      'Unauthorized copying, reproduction, redistribution, or sale of the App or Content.',
      'Use of the App for unlawful purposes.',
      'Any other conduct the Company deems inappropriate.',
    ],
  },
  {
    id: 'streaming',
    title: 'Article 9 (Streaming and Recording)',
    paragraphs: [
      'The Company generally permits users to use the App through live streaming, video uploads, recorded broadcasts, and similar methods (collectively, “Streaming”). Streaming that includes paid plan content is also permitted within the scope of this Article.',
      'When engaging in Streaming, users shall comply with each of the following.',
      'If necessary for operation of the App, the Company may restrict or prohibit specific Streaming due to changes to these Terms, changes to Content, or other reasons. In such cases, the Company will notify users by reasonable means.',
      'For inquiries regarding Streaming, contact the address in Article 16.',
    ],
    points: [
      'Use the user’s own account (sharing, lending, or impersonation of accounts is prohibited).',
      'Do not use Streaming for unauthorized copying, reproduction, redistribution, or sale of the App or Content.',
      'Do not infringe the rights of the Company or third parties.',
      'Do not engage in conduct prohibited under these Terms.',
    ],
  },
  {
    id: 'intellectual',
    title: 'Article 10 (Intellectual Property)',
    paragraphs: [
      'Copyrights, trademark rights, and other intellectual property rights in the App and Content belong to the Company or legitimate right holders. Users may not use them except where expressly permitted by the Company.',
    ],
  },
  {
    id: 'suspension',
    title: 'Article 11 (Suspension of Use)',
    paragraphs: [
      'If a user breaches these Terms or if the Company otherwise deems it necessary for operation of the App, the Company may, without prior notice, restrict the user’s use of the App, suspend, or delete the account.',
    ],
  },
  {
    id: 'disclaimer',
    title: 'Article 12 (Disclaimer)',
    paragraphs: [
      'The Company does not warrant that the App will meet a user’s particular purpose or that it will have expected functions, accuracy, usefulness, or continuity.',
      'The Company shall not be liable for damages arising from use or inability to use the App, except in cases of willful misconduct or gross negligence on the part of the Company.',
      'Even if the Company is liable for damages, liability for slight negligence shall be limited to the equivalent of fees paid by the user to the Company in the month immediately preceding the month in which the damage occurred, except where such limitation is not permitted under the Consumer Contract Act or other laws.',
    ],
  },
  {
    id: 'withdrawal',
    title: 'Article 13 (Account Deletion)',
    paragraphs: [
      'Users may request account deletion in the manner prescribed by the Company.',
      'Account deletion and cancellation of an App Store subscription are separate procedures.',
      'If a subscription is still active, the Company may be unable to complete account deletion until the subscription is no longer active. In that case, cancel the subscription in Settings → Apple ID → Subscriptions (or the App Store subscription settings) first, then request account deletion.',
    ],
  },
  {
    id: 'changes',
    title: 'Article 14 (Changes to the Terms)',
    paragraphs: [
      'The Company may change these Terms when necessary. If there are important changes, the Company will notify users within the App, on its website, or by other appropriate means.',
    ],
  },
  {
    id: 'jurisdiction',
    title: 'Article 15 (Governing Law and Jurisdiction)',
    paragraphs: [
      'These Terms are governed by the laws of Japan. All disputes between the Company and users regarding the App shall be subject to the exclusive jurisdiction of the Tokyo District Court or Tokyo Summary Court in the first instance, depending on the amount in controversy.',
    ],
  },
  {
    id: 'contact',
    title: 'Article 16 (Contact)',
    paragraphs: [
      'For inquiries regarding these Terms, contact:',
      'KindWords LLC (Godo Kaisha KindWords)',
      'Email: toshiotawa@me.com',
    ],
  },
];

const webHighlightsJa: string[] = [
  '本サービスはジャズ学習支援を目的としたウェブサービスです。',
  '有料プランはライブラリ（月額2,980円（税込））と上位プランのライブラリ＋レッスン（月額5,980円（税込））です。7日間無料トライアルはFree会員からのライブラリ＋レッスン初回申込時のみ対象となります（既存ライブラリ会員からのアップグレード・過去の無料体験利用済みは対象外。年額プランは新規受付終了、既存契約者のみ継続・月額変更可）。新規のお申込みは、日本国内ではライブラリ＋レッスンプラン、日本国外ではライブラリプランのみ受け付けます。',
  'お支払いはStripeまたはLemon Squeezy等を通じて行い、トライアル終了後は月額プランは1か月単位、年額プランは1年単位で自動更新されます。解約は次回更新前までに所定の手続きが必要です。',
  '実況配信・動画投稿は原則として許可されています（第9条）。有料コンテンツを含む配信も可能です。',
  '禁止事項、免責、個人情報の取扱いは本規約およびプライバシーポリシーに従います。',
];

const webHighlightsEn: string[] = [
  'The Service is a web-based platform for jazz learning support.',
  'Paid plans are Library (¥2,980/month tax incl. or $12.99/month) and Library + Lesson (¥5,980/month tax incl.). The 7-day free trial applies only to eligible first-time Library + Lesson signups from a Free account (not available for upgrades from Library or if previously used). Annual plans are closed to new signups; existing annual subscribers remain active until cancelled or switched to monthly. New signups are limited to Library + Lesson in Japan and to Library outside Japan.',
  'Payment is processed through Stripe, Lemon Squeezy, or other designated processors; after any trial, monthly plans renew every month and annual plans renew every year. Cancel before the next renewal as instructed.',
  'Live streaming and video uploads are generally permitted (Article 9), including paid plan content.',
  'Prohibited conduct, disclaimers, and personal data handling are governed by these Terms and the Privacy Policy.',
];

const iosHighlightsJa: string[] = [
  '本アプリはジャズ学習支援を目的としたiOSアプリです。',
  '有料プランはライブラリ（月額）と上位プランのライブラリ＋レッスン（月額）の2種類で、価格は利用時点のApp Storeの表示に従います（年額ライブラリは新規受付終了、既存契約者のみ継続・月額変更可）。7日間無料トライアルはライブラリ＋レッスンの初回申込時のみ対象となります（同一サブスクリプショングループでの利用履歴等により対象外となる場合あり）。新規のお申込みは、日本国内ではライブラリ＋レッスンプラン、日本国外ではライブラリプランのみ受け付けます。',
  '課金・解約・返金はAppleのIn-App PurchaseおよびApp Storeの設定に従います。アプリを削除しただけではサブスクリプションは解約されません。',
  '実況配信・動画投稿は原則として許可されています（第9条）。有料コンテンツを含む配信も可能です。',
  '個人情報はiOS版プライバシーポリシーに従います。',
];

const iosHighlightsEn: string[] = [
  'The App is an iOS application for jazz learning support.',
  'Paid plans are Library (monthly) and the higher-tier Library + Lesson (monthly); pricing follows the App Store display at the time of purchase (the annual Library plan is closed to new signups; existing annual subscribers may continue or switch to monthly). A seven-day free trial applies only to eligible first-time Library + Lesson signups (subject to Apple’s eligibility rules for the subscription group). New signups are limited to Library + Lesson in Japan and to Library outside Japan.',
  'Billing, cancellation, and refunds follow Apple In-App Purchase and App Store settings. Deleting the App does not cancel the subscription.',
  'Live streaming and video uploads are generally permitted (Article 9), including paid plan content.',
  'Personal information is handled under the iOS Privacy Policy.',
];

const LAST_UPDATED = '2027年1月1日';
const LAST_UPDATED_EN = 'January 1, 2027';

const LAST_UPDATED_DE = '1. Januar 2027';

const webTermsDe: TermsArticle[] = [
  {
    id: 'notice',
    title: 'Hinweis zur maßgeblichen Fassung',
    paragraphs: [
      'Hinweis: Diese deutsche Fassung dient der besseren Verständlichkeit. Im Zweifel oder bei Abweichungen sind die japanische bzw. englische Originalfassung rechtlich maßgeblich.',
    ],
  },
  {
    id: 'application',
    title: 'Artikel 1 (Geltungsbereich)',
    paragraphs: [
      'Diese Nutzungsbedingungen gelten für alle Rechtsbeziehungen zwischen dem Unternehmen und den Nutzern im Zusammenhang mit der Nutzung des Dienstes.',
      'Regeln, Richtlinien, Hinweise und vergleichbare Dokumente, die das Unternehmen im Dienst veröffentlicht, sind Bestandteil dieser Nutzungsbedingungen.',
      'Die Verarbeitung personenbezogener Daten richtet sich nach der gesondert bereitgestellten Datenschutzerklärung.',
    ],
  },
  {
    id: 'definitions',
    title: 'Artikel 2 (Begriffsbestimmungen)',
    paragraphs: ['Die in diesen Nutzungsbedingungen verwendeten Begriffe haben folgende Bedeutung:'],
    points: [
      '„Nutzer“ bezeichnet jede Person, die den Dienst aufruft, sich registriert oder ihn nutzt.',
      '„Mitglied“ bezeichnet eine Person, die die Registrierung in der vom Unternehmen vorgesehenen Weise abgeschlossen hat und bestätigt wurde.',
      '„Bibliothek-Plan“ bezeichnet den kostenpflichtigen Basisplan des Unternehmens; „Bibliothek + Lektionen-Plan“ bezeichnet den höherwertigen Plan, der Bibliothek-Funktionen mit persönlichem Lektionen kombiniert.',
      '„Inhalte“ bezeichnet sämtliche im Dienst bereitgestellten Informationen, einschließlich Text, Audio, Bildern, Videos, Noten, Daten, Lehrmaterialien und Auswertungsergebnissen.',
    ],
  },
  {
    id: 'registration',
    title: 'Artikel 3 (Registrierung)',
    paragraphs: [
      'Personen, die sich registrieren möchten, stellen den Antrag auf die vom Unternehmen vorgesehene Weise.',
      'Das Unternehmen kann eine Registrierung ablehnen oder nachträglich widerrufen, wenn einer der folgenden Gründe vorliegt:',
    ],
    points: [
      'Es wurden unrichtige Angaben gemacht.',
      'Die Person wurde bereits früher wegen eines Verstoßes gegen diese Bedingungen gesperrt oder sanktioniert.',
      'Die Person ist minderjährig und verfügt nicht über die Einwilligung eines gesetzlichen Vertreters.',
      'Das Unternehmen hält die Registrierung aus sonstigen Gründen für unangemessen.',
    ],
  },
  {
    id: 'account',
    title: 'Artikel 4 (Kontoverwaltung)',
    paragraphs: [
      'Mitglieder verwalten ihre Kontodaten eigenverantwortlich und dürfen Dritten die Nutzung nicht gestatten sowie ihr Konto nicht verleihen, übertragen oder umschreiben lassen.',
      'Für Schäden durch unzureichende Kontoverwaltung, Bedienungsfehler oder Nutzung durch Dritte haftet das Unternehmen nicht, außer bei Vorsatz oder grober Fahrlässigkeit.',
    ],
  },
  {
    id: 'service',
    title: 'Artikel 5 (Leistungsinhalt)',
    paragraphs: [
      'Das Unternehmen bietet Dienste zum Jazz-Lernen an, darunter Lehrmaterialien, Audiodateien, Spielhilfen, Bewertungsfunktionen, Fortschrittsverwaltung und zugehörige Funktionen.',
      'Das Unternehmen kann den Dienst ganz oder teilweise ändern, erweitern, aussetzen oder einstellen, soweit dies für Verbesserungen, Wartung, gesetzliche Vorgaben oder aus anderen Gründen erforderlich ist.',
    ],
  },
  {
    id: 'fees',
    title: 'Artikel 6 (Entgelte)',
    paragraphs: [
      'Für Neuanmeldungen stehen der Bibliothek-Plan (¥2,980/Monat inkl. Steuer oder $12.99/Monat) und der höherwertige Bibliothek + Lektionen-Plan (¥5,980/Monat inkl. Steuer) je nach Kontowährung zur Verfügung (bestehende monatliche Stripe Bibliothek-Mitglieder können sofort gegen anteilige Berechnung upgraden). Jahrespläne (¥34,800/Jahr oder $99.99/Jahr) sind für Neuanmeldungen geschlossen; bestehende Jahresabonnenten laufen zu ihren aktuellen Bedingungen weiter. Neuanmeldungen sind in Japan nur für Bibliothek + Lektionen und außerhalb Japans nur für Bibliothek möglich.',
      'Berechtigte Nutzer können ausschließlich bei der erstmaligen Anmeldung für den Bibliothek + Lektionen-Plan von einem Free-Konto eine 7-tägige kostenlose Testphase („Testphase“) erhalten. Einzelne Bibliothek-Anmeldungen, Upgrades von einem bestehenden Bibliothek-Plan sowie Nutzer mit bereits genutzter Testphase sind nicht berechtigt.',
      'Die Preise werden auf dem Antrags-, Bestell- oder Checkout-Bildschirm angegeben.',
      'Das Unternehmen kann Preise bei Bedarf anpassen und informiert Nutzer vorab in angemessener Weise über Zeitpunkt und Inhalt der Änderung.',
    ],
  },
  {
    id: 'payment',
    title: 'Artikel 7 (Zahlung, Verlängerung und Kündigung)',
    paragraphs: [
      'Zahlungen für kostenpflichtige Pläne erfolgen über Stripe, Lemon Squeezy oder andere vom Unternehmen benannte Zahlungsdienstleister.',
      'Wird eine Testphase gewährt, wird der erste Betrag am Tag nach Ende der Testphase abgebucht; anschließend verlängert sich der Plan automatisch im gewählten Intervall (monatlich bzw. jährlich). Bei Kündigung während der Testphase fallen keine Kosten an.',
      'Ohne Testphase startet die automatische Verlängerung am Tag des Vertragsabschlusses und das erste Entgelt wird sofort fällig.',
      'Ohne fristgerechte Kündigung vor dem nächsten Verlängerungsdatum verlängert sich der Plan zu denselben Bedingungen.',
      'Nach einer Kündigung können Sie den gebuchten Plan bis zum Ende des bereits bezahlten Zeitraums weiter nutzen.',
      'Sofern nicht gesetzlich vorgeschrieben, werden bereits gezahlte Entgelte nicht erstattet.',
      'Einzelheiten zu Zahlung, Abrechnung, Erstattung und Kündigung ergeben sich aus unseren rechtlichen Hinweisen (Specified Commercial Transactions Act) sowie dem Checkout-Bildschirm.',
    ],
  },
  {
    id: 'prohibited',
    title: 'Artikel 8 (Verbotene Handlungen)',
    paragraphs: ['Bei der Nutzung des Dienstes sind folgende Handlungen untersagt:'],
    points: [
      'Verstöße gegen Gesetze oder die guten Sitten.',
      'Verletzungen von Urheber-, Marken-, Persönlichkeits-, Datenschutz- oder sonstigen Rechten des Unternehmens oder Dritter.',
      'Handlungen, die den Betrieb des Dienstes stören oder stören können.',
      'Unbefugter Zugriff, Reverse Engineering, Quellcodeanalyse, Schwachstellensuche oder übermäßige Last.',
      'Übertragung, Verleih, Weitergabe oder Vortäuschung fremder Konten.',
      'Unbefugtes Kopieren, Vervielfältigen, Weiterverbreiten oder Verkaufen des Dienstes oder der Inhalte.',
      'Nutzung des Dienstes zu rechtswidrigen Zwecken.',
      'Sonstige Handlungen, die das Unternehmen für unangemessen hält.',
    ],
  },
  {
    id: 'streaming',
    title: 'Artikel 9 (Streaming und Aufzeichnung)',
    paragraphs: [
      'Das Unternehmen gestattet Nutzern grundsätzlich die Nutzung des Dienstes für Livestreams, Video-Uploads, Aufzeichnungen und ähnliche Formate („Streaming“), einschließlich kostenpflichtiger Inhalte im Rahmen dieses Artikels.',
      'Beim Streaming müssen Nutzer die folgenden Bedingungen einhalten:',
      'Soweit für den Betrieb des Dienstes erforderlich, kann das Unternehmen bestimmtes Streaming einschränken oder untersagen und informiert Nutzer darüber in angemessener Weise.',
      'Bei Fragen zum Streaming wenden Sie sich bitte an den Kontakt in Artikel 16.',
    ],
    points: [
      'Verwendung des eigenen Kontos (Teilen, Verleihen oder Identitätsmissbrauch sind untersagt).',
      'Keine Nutzung zum unbefugten Kopieren, Weiterverbreiten oder Verkaufen des Dienstes oder der Inhalte.',
      'Keine Verletzung von Rechten des Unternehmens oder Dritter.',
      'Keine Handlungen, die nach diesen Bedingungen verboten sind.',
    ],
  },
  {
    id: 'intellectual',
    title: 'Artikel 10 (Geistiges Eigentum)',
    paragraphs: [
      'Urheberrechte, Markenrechte und sonstige Rechte des geistigen Eigentums am Dienst und an den Inhalten verbleiben beim Unternehmen oder den berechtigten Rechteinhabern.',
    ],
  },
  {
    id: 'suspension',
    title: 'Artikel 11 (Nutzungseinschränkung und Sperrung)',
    paragraphs: [
      'Bei Verstößen gegen diese Bedingungen oder betrieblicher Notwendigkeit kann das Unternehmen ohne vorherige Ankündigung den Zugang einschränken sowie das Konto sperren oder löschen.',
    ],
  },
  {
    id: 'disclaimer',
    title: 'Artikel 12 (Haftungsausschluss)',
    paragraphs: [
      'Das Unternehmen garantiert nicht, dass der Dienst für einen bestimmten Zweck geeignet ist oder jederzeit fehlerfrei und unterbrechungsfrei zur Verfügung steht.',
      'Das Unternehmen haftet nicht für Schäden aus der Nutzung oder Nichtverfügbarkeit des Dienstes, außer bei Vorsatz oder grober Fahrlässigkeit.',
      'Soweit eine Haftung für leichte Fahrlässigkeit besteht, ist sie auf die Summe der vom Nutzer im Vormonat gezahlten Entgelte beschränkt, sofern zwingendes Recht nichts anderes bestimmt.',
    ],
  },
  {
    id: 'withdrawal',
    title: 'Artikel 13 (Kündigung der Mitgliedschaft)',
    paragraphs: [
      'Mitglieder können ihre Mitgliedschaft in der vom Unternehmen vorgesehenen Weise beenden.',
      'Die Kündigung eines kostenpflichtigen Plans und die Löschung des Kontos erfordern unter Umständen getrennte Schritte.',
    ],
  },
  {
    id: 'changes',
    title: 'Artikel 14 (Änderungen dieser Bedingungen)',
    paragraphs: [
      'Das Unternehmen kann diese Bedingungen bei Bedarf ändern. Über wesentliche Änderungen informieren wir innerhalb des Dienstes oder auf andere geeignete Weise.',
    ],
  },
  {
    id: 'jurisdiction',
    title: 'Artikel 15 (Anwendbares Recht und Gerichtsstand)',
    paragraphs: [
      'Diese Bedingungen unterliegen japanischem Recht. Ausschließlicher Gerichtsstand in erster Instanz ist je nach Streitwert das Bezirksgericht Tokio (Tokyo District Court) oder das Amtsgericht Tokio (Tokyo Summary Court).',
    ],
  },
  {
    id: 'contact',
    title: 'Artikel 16 (Kontakt)',
    paragraphs: [
      'Bei Fragen zu diesen Nutzungsbedingungen wenden Sie sich bitte an:',
      'KindWords LLC (Godo Kaisha KindWords)',
      'E-Mail: toshiotawa@me.com',
    ],
  },
];

const iosTermsDe: TermsArticle[] = [
  {
    id: 'notice',
    title: 'Hinweis zur maßgeblichen Fassung',
    paragraphs: [
      'Hinweis: Diese deutsche Fassung dient der besseren Verständlichkeit. Im Zweifel oder bei Abweichungen sind die japanische bzw. englische Originalfassung rechtlich maßgeblich.',
    ],
  },
  {
    id: 'application',
    title: 'Artikel 1 (Geltungsbereich)',
    paragraphs: [
      'Diese Nutzungsbedingungen gelten für alle Beziehungen zwischen dem Unternehmen und den Nutzern bezüglich der Nutzung der iOS-App.',
      'Die Verarbeitung personenbezogener Daten richtet sich nach der gesondert bereitgestellten iOS-Datenschutzerklärung.',
      'Für Käufe über die App gelten ergänzend die Nutzungsbedingungen von Apple, die App Store-Regeln und weitere Bestimmungen von Apple.',
    ],
  },
  {
    id: 'definitions',
    title: 'Artikel 2 (Begriffsbestimmungen)',
    paragraphs: ['Die verwendeten Begriffe haben folgende Bedeutung:'],
    points: [
      '„Nutzer“ bezeichnet jede Person, die die App herunterlädt, aufruft oder nutzt.',
      '„Mitglied“ bezeichnet eine Person mit abgeschlossener Kontoregistrierung.',
      '„Bibliothek-Plan“ bezeichnet das kostenpflichtige Basis-Abo in der App; „Bibliothek + Lektionen-Plan“ bezeichnet das höherwertige Abo mit persönlichem Lektionen.',
      '„Inhalte“ bezeichnet sämtliche in der App bereitgestellten Texte, Audiodaten, Bilder, Videos, Noten, Daten, Lehrmaterialien und Auswertungen.',
    ],
  },
  {
    id: 'registration',
    title: 'Artikel 3 (Registrierung)',
    paragraphs: [
      'Nutzer können ein Konto in der vom Unternehmen vorgesehenen Weise erstellen.',
      'Das Unternehmen kann die Registrierung ablehnen oder widerrufen, wenn unrichtige Angaben gemacht wurden, frühere Sperren vorliegen, Minderjährige ohne Einwilligung handeln oder sonstige triftige Gründe bestehen.',
    ],
  },
  {
    id: 'account',
    title: 'Artikel 4 (Kontoverwaltung)',
    paragraphs: [
      'Nutzer verwalten ihre Kontodaten eigenverantwortlich und dürfen sie nicht an Dritte weitergeben, verleihen oder übertragen.',
      'Das Unternehmen haftet nicht für Schäden aus unzureichender Kontoverwaltung, außer bei Vorsatz oder grober Fahrlässigkeit.',
    ],
  },
  {
    id: 'service',
    title: 'Artikel 5 (Inhalt der App)',
    paragraphs: [
      'Das Unternehmen bietet Jazz-Lernfunktionen, darunter Lehrmaterialien, Audiodateien, Spielhilfen, Bewertungen und Fortschrittsverwaltung.',
      'Das Unternehmen kann die App ganz oder teilweise ändern, erweitern, aussetzen oder einstellen, soweit dies für Wartung, Verbesserung oder rechtliche Vorgaben nötig ist.',
    ],
  },
  {
    id: 'fees',
    title: 'Artikel 6 (Entgelte)',
    paragraphs: [
      'Für Neuanmeldungen in der App stehen der Bibliothek-Plan (monatlich) und der höherwertige Bibliothek + Lektionen-Plan (monatlich) als automatisch verlängernde App Store-Abos zur Verfügung. Der jährliche Bibliothek-Plan ist für Neuanmeldungen geschlossen.',
      'Der jeweils gültige Preis richtet sich nach der Anzeige im App Store zum Kaufzeitpunkt (ggf. inkl. Steuer) und kann je nach Land, Währung und Apple-Preisgestaltung variieren.',
      'Eine 7-tägige kostenlose Testphase gilt ausschließlich für berechtigte Erst-Anmeldungen für Bibliothek + Lektionen. Die Berechtigung richtet sich nach den Regeln von Apple für die Abo-Gruppe.',
    ],
  },
  {
    id: 'iap',
    title: 'Artikel 7 (Abrechnung, Verlängerung, Kündigung und Erstattung)',
    paragraphs: [
      'Kauf, Abrechnung und Zahlung erfolgen über Apple In-App Purchase.',
      'Abos verlängern sich automatisch gemäß dem gewählten Intervall, sofern sie nicht gekündigt werden. Die Verwaltung und Kündigung erfolgen in den Apple Account- oder App Store-Einstellungen.',
      'Das Löschen der App allein kündigt das Abonnement nicht.',
      'Erstattungen richten sich ausschließlich nach den Richtlinien von Apple.',
    ],
  },
  {
    id: 'prohibited',
    title: 'Artikel 8 (Verbotene Handlungen)',
    paragraphs: ['Untersagt sind insbesondere Gesetzesverstöße, Rechtsverletzungen, Störungen des Betriebs, Reverse Engineering, Kontoweiter­gabe sowie unbefugtes Kopieren oder Verkaufen von Inhalten.'],
  },
  {
    id: 'streaming',
    title: 'Artikel 9 (Streaming und Aufzeichnung)',
    paragraphs: [
      'Livestreams, Video-Uploads und Aufzeichnungen der App sind grundsätzlich erlaubt (einschließlich kostenpflichtiger Inhalte), sofern das eigene Konto genutzt wird und keine Rechte Dritter oder Bestimmungen dieser Bedingungen verletzt werden.',
    ],
  },
  {
    id: 'intellectual',
    title: 'Artikel 10 (Geistiges Eigentum)',
    paragraphs: [
      'Alle Urheber-, Marken- und sonstigen Schutzrechte an App und Inhalten verbleiben beim Unternehmen oder den jeweiligen Rechteinhabern.',
    ],
  },
  {
    id: 'suspension',
    title: 'Artikel 11 (Sperrung)',
    paragraphs: [
      'Bei Verstößen gegen diese Bedingungen kann das Unternehmen den Zugang einschränken sowie das Konto ohne Vorankündigung sperren oder löschen.',
    ],
  },
  {
    id: 'disclaimer',
    title: 'Artikel 12 (Haftungsausschluss)',
    paragraphs: [
      'Das Unternehmen haftet nicht für Schäden aus der Nutzung oder Nichtverfügbarkeit der App, außer bei Vorsatz oder grober Fahrlässigkeit. Bei leichter Fahrlässigkeit ist die Haftung auf die Entgelte des Vormonats beschränkt, sofern zwingendes Recht nichts anderes vorsieht.',
    ],
  },
  {
    id: 'withdrawal',
    title: 'Artikel 13 (Kontolöschung)',
    paragraphs: [
      'Die Kontolöschung und die Kündigung eines App Store-Abonnements sind getrennte Vorgänge. Bitte kündigen Sie ein aktives Abo zuerst unter Einstellungen → Apple-ID → Abonnements.',
    ],
  },
  {
    id: 'changes',
    title: 'Artikel 14 (Änderungen)',
    paragraphs: [
      'Das Unternehmen kann diese Bedingungen bei Bedarf anpassen und informiert Nutzer bei wesentlichen Änderungen in der App oder auf der Website.',
    ],
  },
  {
    id: 'jurisdiction',
    title: 'Artikel 15 (Anwendbares Recht und Gerichtsstand)',
    paragraphs: [
      'Es gilt japanisches Recht. Ausschließlicher Gerichtsstand in erster Instanz ist je nach Streitwert das Bezirksgericht Tokio oder das Amtsgericht Tokio.',
    ],
  },
  {
    id: 'contact',
    title: 'Artikel 16 (Kontakt)',
    paragraphs: [
      'KindWords LLC (Godo Kaisha KindWords)',
      'E-Mail: toshiotawa@me.com',
    ],
  },
];

const webHighlightsDe: string[] = [
  'Hinweis: Im Zweifel sind die japanische bzw. englische Originalfassung rechtlich maßgeblich.',
  'Der Dienst ist eine webbasierte Plattform zum Jazz-Lernen.',
  'Kostenpflichtige Pläne sind Bibliothek (¥2,980/Monat oder $12.99/Monat) und Bibliothek + Lektionen (¥5,980/Monat). Die 7-tägige Testphase gilt nur für berechtigte Erst-Anmeldungen für Bibliothek + Lektionen von einem Free-Konto. Neuanmeldungen sind in Japan nur für Bibliothek + Lektionen und außerhalb Japans nur für Bibliothek möglich.',
  'Die Abrechnung erfolgt über Stripe oder Lemon Squeezy mit automatischer Verlängerung. Kündigung ist jederzeit vor dem nächsten Verlängerungsdatum möglich.',
  'Streaming und Video-Uploads sind grundsätzlich erlaubt (Artikel 9).',
];

const iosHighlightsDe: string[] = [
  'Hinweis: Im Zweifel sind die japanische bzw. englische Originalfassung rechtlich maßgeblich.',
  'Die App ist eine iOS-Anwendung zum Jazz-Lernen.',
  'Kostenpflichtige Pläne sind Bibliothek (monatlich) und Bibliothek + Lektionen (monatlich) gemäß der Anzeige im App Store.',
  'Abrechnung, Kündigung und Erstattungen erfolgen über Apple In-App Purchase. Das Löschen der App kündigt das Abo nicht.',
  'Streaming und Video-Uploads sind grundsätzlich erlaubt (Artikel 9).',
];

const LAST_UPDATED_FR = '1er janvier 2027';

const webTermsFr: TermsArticle[] = [
  {
    id: 'notice',
    title: 'Note relative à la version faisant foi',
    paragraphs: [
      'Note : cette version française est fournie à titre indicatif pour faciliter la compréhension. En cas de divergence ou de doute, les versions originales japonaise ou anglaise font juridiquement foi.',
    ],
  },
  {
    id: 'application',
    title: 'Article 1 (Champ d’application)',
    paragraphs: [
      'Les présentes Conditions s’appliquent à toute relation entre la Société et les utilisateurs concernant l’utilisation du Service.',
      'Les règles, guides, avis et documents publiés par la Société sur le Service font partie intégrante des présentes Conditions.',
      'Le traitement des données personnelles est régi par la Politique de confidentialité fournie séparément.',
    ],
  },
  {
    id: 'definitions',
    title: 'Article 2 (Définitions)',
    paragraphs: ['Les termes utilisés dans les présentes Conditions sont définis comme suit :'],
    points: [
      '« Utilisateur » désigne toute personne qui consulte, s’inscrit ou utilise le Service.',
      '« Membre » désigne toute personne ayant achevé son inscription selon les modalités fixées par la Société.',
      '« Plan Bibliothèque » désigne l’offre payante de base ; « Plan Bibliothèque + Leçons » désigne l’offre supérieure incluant des leçons personnalisées.',
      '« Contenu » désigne l’ensemble des textes, audios, images, vidéos, partitions, données, supports pédagogiques et résultats d’évaluation.',
    ],
  },
  {
    id: 'registration',
    title: 'Article 3 (Inscription)',
    paragraphs: [
      'Toute personne souhaitant s’inscrire suit la procédure prévue par la Société.',
      'La Société peut refuser ou annuler une inscription en cas d’informations inexactes, de suspension antérieure, d’absence d’accord du représentant légal pour un mineur ou pour tout motif légitime.',
    ],
  },
  {
    id: 'account',
    title: 'Article 4 (Gestion du compte)',
    paragraphs: [
      'Les membres gèrent leurs identifiants sous leur responsabilité et ne peuvent ni partager, ni prêter, ni céder leur compte à un tiers.',
      'La Société décline toute responsabilité en cas de mauvaise gestion du compte ou d’usage par un tiers, sauf faute intentionnelle ou faute lourde.',
    ],
  },
  {
    id: 'service',
    title: 'Article 5 (Contenu du Service)',
    paragraphs: [
      'La Société fournit des outils d’apprentissage du jazz : supports, pistes audio, modes de jeu, évaluation et suivi de progression.',
      'La Société peut modifier, suspendre ou interrompre tout ou partie du Service pour maintenance, amélioration ou obligation légale.',
    ],
  },
  {
    id: 'fees',
    title: 'Article 6 (Tarifs)',
    paragraphs: [
      'Les offres ouvertes aux nouvelles inscriptions sont le Plan Bibliothèque (¥2,980/mois ou $12.99/mois) et le Plan Bibliothèque + Leçons (¥5,980/mois), selon la devise du compte (mise à niveau immédiate au prorata pour les abonnés mensuels Stripe Bibliothèque). Les plans annuels sont fermés aux nouvelles inscriptions. Les nouvelles souscriptions sont limitées à Bibliothèque + Leçons au Japon et à Bibliothèque hors du Japon.',
      'Un essai gratuit de 7 jours peut être accordé uniquement lors d’une première souscription à Bibliothèque + Leçons depuis un compte Free.',
      'Les tarifs sont affichés sur l’écran de souscription ou de paiement.',
    ],
  },
  {
    id: 'payment',
    title: 'Article 7 (Paiement, renouvellement et résiliation)',
    paragraphs: [
      'Les paiements sont traités par Stripe, Lemon Squeezy ou tout prestataire désigné par la Société.',
      'En cas d’essai gratuit, la première facturation intervient le lendemain de la fin de l’essai ; aucune somme n’est facturée si vous résiliez avant son terme.',
      'Sans résiliation avant la date d’échéance suivante, l’abonnement se renouvelle automatiquement aux mêmes conditions.',
      'Après résiliation, l’accès reste ouvert jusqu’à la fin de la période déjà réglée. Sauf obligation légale, les paiements ne sont pas remboursables.',
    ],
  },
  {
    id: 'prohibited',
    title: 'Article 8 (Comportements interdits)',
    paragraphs: ['Sont interdits : toute violation de la loi, atteinte aux droits de propriété intellectuelle, perturbation du Service, rétro-ingénierie, partage de compte ainsi que toute copie ou revente non autorisée du Contenu.'],
  },
  {
    id: 'streaming',
    title: 'Article 9 (Streaming et enregistrement)',
    paragraphs: [
      'La Société autorise en principe la diffusion en direct et la publication de vidéos du Service (y compris du contenu payant) avec votre propre compte, sans atteinte aux droits des tiers ni violation des présentes Conditions.',
    ],
  },
  {
    id: 'intellectual',
    title: 'Article 10 (Propriété intellectuelle)',
    paragraphs: [
      'Les droits d’auteur, marques et autres droits de propriété intellectuelle sur le Service et le Contenu appartiennent à la Société ou à leurs titulaires légitimes.',
    ],
  },
  {
    id: 'suspension',
    title: 'Article 11 (Suspension)',
    paragraphs: [
      'En cas de manquement aux présentes Conditions, la Société peut restreindre l’accès, suspendre ou supprimer le compte sans préavis.',
    ],
  },
  {
    id: 'disclaimer',
    title: 'Article 12 (Limitation de responsabilité)',
    paragraphs: [
      'La Société ne garantit ni l’absence d’interruption ni l’adéquation à un objectif particulier. Hors faute intentionnelle ou lourde, toute responsabilité pour faute légère est limitée au montant payé au cours du mois précédent, dans la mesure permise par la loi.',
    ],
  },
  {
    id: 'withdrawal',
    title: 'Article 13 (Suppression du compte)',
    paragraphs: [
      'Les membres peuvent fermer leur compte selon la procédure prévue. La résiliation d’un abonnement payant et la suppression du compte peuvent nécessiter deux démarches distinctes.',
    ],
  },
  {
    id: 'changes',
    title: 'Article 14 (Modifications)',
    paragraphs: [
      'La Société peut modifier les présentes Conditions et informera les utilisateurs de tout changement important.',
    ],
  },
  {
    id: 'jurisdiction',
    title: 'Article 15 (Droit applicable et juridiction)',
    paragraphs: [
      'Les présentes Conditions sont régies par le droit japonais. Tout litige relève en première instance de la compétence exclusive du Tribunal de district de Tokyo ou du Tribunal sommaire de Tokyo.',
    ],
  },
  {
    id: 'contact',
    title: 'Article 16 (Contact)',
    paragraphs: ['KindWords LLC (Godo Kaisha KindWords)', 'E-mail : toshiotawa@me.com'],
  },
];

const LAST_UPDATED_ZH_HANT = '2027年1月1日';

const webTermsZhHant: TermsArticle[] = [
  {
    id: 'notice',
    title: '正式版本說明',
    paragraphs: [
      '備註：此繁體中文版本僅供理解之用。若解釋上有差異或文字不清楚，以日文或英文原文為法律效力準據。',
    ],
  },
  {
    id: 'application',
    title: '第 1 條（適用範圍）',
    paragraphs: [
      '本服務條款適用於使用者與本公司之間關於 Jazzify 網頁服務（以下稱「本服務」）的一切關係。',
      '本公司於本服務上公告的規則、指南、通知及類似文件，均構成本條款之一部分。',
      '與本服務相關之個人資料處理，依另行公布之隱私權政策辦理。',
    ],
  },
  {
    id: 'definitions',
    title: '第 2 條（定義）',
    paragraphs: ['本條款所用用語定義如下：'],
    points: [
      '「使用者」係指瀏覽、註冊或使用本服務之任何人。',
      '「會員」係指依本公司規定方式完成註冊並經本公司核准之人。',
      '「資料庫方案」係指本公司透過本服務提供之基礎付費方案；「資料庫＋課程方案」係指結合資料庫功能與課程之進階付費方案。',
      '「內容」係指本服務所提供之一切資訊，包括文字、音訊、圖片、影片、樂譜、資料、教材與評分結果。',
    ],
  },
  {
    id: 'registration',
    title: '第 3 條（會員註冊）',
    paragraphs: [
      '欲註冊為會員者，應依本公司規定之方式提出申請。',
      '本公司若認定申請人符合下列任一情形，得拒絕註冊，或於核准後撤銷註冊：',
    ],
    points: [
      '提交不實資訊。',
      '曾因違反本條款而受停權或其他處分。',
      '為未成年人且未取得法定代理人同意。',
      '本公司另行認定不適合註冊者。',
    ],
  },
  {
    id: 'account',
    title: '第 4 條（帳號管理）',
    paragraphs: [
      '會員應自行負責妥善管理其帳號資訊，不得供第三方使用、出借、轉讓或變更名義。',
      '因帳號管理不善、使用錯誤或遭第三方使用所致之損害，除本公司有故意或重大過失外，本公司概不負責。',
    ],
  },
  {
    id: 'service',
    title: '第 5 條（服務內容）',
    paragraphs: [
      '本公司提供爵士樂學習支援服務，包括教材、音訊、演奏輔助、即時評估、進度管理及相關功能。',
      '本公司得因功能改善、系統維護、法令遵循或其他理由，變更、新增、暫停或終止本服務之全部或一部。',
    ],
  },
  {
    id: 'fees',
    title: '第 6 條（費用）',
    paragraphs: [
      '目前開放新訂閱之付費方案為資料庫方案（含稅 ¥2,980/月 或 $12.99/月）及進階之資料庫＋課程方案（含稅 ¥5,980/月），依帳號計費幣別而定（現有 Stripe 月繳資料庫會員可立即升級，並於升級時依比例補收差額）。年繳方案（含稅 ¥34,800/年 或 $99.99/年）已停止受理新訂閱；現有年繳會員於取消或改為月繳前仍依原條件續約。新訂閱在日本僅限資料庫＋課程方案，在日本以外地區僅限資料庫方案。',
      '符合資格之使用者僅於自 Free 帳號首次訂閱資料庫＋課程方案時，得享有 7 天免費試用期（以下稱「試用」）。單獨訂閱資料庫、自現有資料庫方案升級、曾使用過免費試用者及其他不符資格者，不適用本試用。',
      '各項費用將顯示於申請畫面、結帳畫面或本公司指定之其他方式。',
      '本公司得於必要時調整費用；調整時將以合理方式事前通知生效日期及變更內容。',
    ],
  },
  {
    id: 'payment',
    title: '第 7 條（付款、自動續約與取消）',
    paragraphs: [
      '付費方案（資料庫方案及資料庫＋課程方案，下同）之付款係透過 Stripe、Lemon Squeezy 或本公司指定之其他金流服務商辦理。',
      '若享有試用，首次扣款日為試用期結束之翌日，並依訂閱時所選方案自動續約（月繳方案每月續約、年繳方案每年續約）。若使用者於試用期間依本公司規定方式完成取消，將不予收費。',
      '若未享有試用，付費方案自完成訂閱之日起依所選方案自動續約，並相應收取首期費用。',
      '除非使用者於下次續約日前依本公司規定方式完成取消，否則方案將依相同條件自動續約。',
      '取消後，使用者仍可繼續使用所訂閱之付費方案至已付款週期結束為止。',
      '除法令另有規定外，已支付之費用恕不退還。',
      '付款、計費、退款、取消及其他銷售條件之詳情，依本公司特定商業交易法標示及結帳畫面記載為準。',
    ],
  },
  {
    id: 'prohibited',
    title: '第 8 條（禁止事項）',
    paragraphs: ['使用者使用本服務時，不得從事下列任一行為：'],
    points: [
      '違反法令或公序良俗之行為。',
      '侵害本公司或第三方之智慧財產權、名譽、信用、隱私或其他權利或利益之行為。',
      '妨礙或可能妨礙本服務營運之行為。',
      '未經授權之存取、逆向工程、原始碼分析、弱點探測或施加過度負載。',
      '轉讓、出借、共用帳號或冒用他人身分。',
      '未經授權複製、重製、再散佈或販售本服務或內容。',
      '將本服務用於不法目的。',
      '其他本公司認定不適當之行為。',
    ],
  },
  {
    id: 'streaming',
    title: '第 9 條（直播與錄影）',
    paragraphs: [
      '本公司原則上允許使用者透過直播、影片上傳、錄影播放及類似方式（合稱「直播等」）使用本服務。於本條範圍內，亦允許包含付費方案內容之直播等。',
      '進行直播等時，使用者應遵守下列各項規定。',
      '如為本服務營運所必要，本公司得因條款修訂、內容變更或其他理由限制或禁止特定直播等，並以合理方式通知使用者。',
      '關於直播等之詢問，請聯繫第 16 條所載聯絡窗口。',
    ],
    points: [
      '使用使用者本人之帳號（禁止共用、出借或冒用帳號）。',
      '不得將直播等用於未經授權複製、重製、再散佈或販售本服務或內容。',
      '不得侵害本公司或第三方之權利。',
      '不得從事本條款禁止之任何行為。',
    ],
  },
  {
    id: 'intellectual',
    title: '第 10 條（智慧財產權）',
    paragraphs: [
      '本服務及內容所涉之著作權、商標權及其他智慧財產權，均歸屬於本公司或合法權利人。除本公司明示許可外，使用者不得任意使用。',
    ],
  },
  {
    id: 'suspension',
    title: '第 11 條（停止使用）',
    paragraphs: [
      '若使用者違反本條款，或本公司另認為營運上有必要時，本公司得不經事前通知，限制使用者使用本服務、暫停或刪除其帳號。',
    ],
  },
  {
    id: 'disclaimer',
    title: '第 12 條（免責聲明）',
    paragraphs: [
      '本公司不保證本服務符合使用者特定目的，亦不保證具備預期功能、準確性、有用性或持續性。',
      '因使用或無法使用本服務所致之損害，除本公司有故意或重大過失外，本公司不負賠償責任。',
      '即使本公司依法須負損害賠償責任，除消費者契約法或其他法令不允許限制之情形外，本公司就輕過失所致損害之賠償上限，以損害發生月份之前一個月內使用者實際支付予本公司之費用總額為限。',
    ],
  },
  {
    id: 'withdrawal',
    title: '第 13 條（退出會員）',
    paragraphs: [
      '會員得依本公司規定方式辦理退會。',
      '取消付費方案（資料庫方案或資料庫＋課程方案）與刪除帳號可能需要分別辦理。',
    ],
  },
  {
    id: 'changes',
    title: '第 14 條（條款變更）',
    paragraphs: [
      '本公司得於必要時修訂本條款。若有重大變更，將透過本服務內公告或其他適當方式通知使用者。',
    ],
  },
  {
    id: 'jurisdiction',
    title: '第 15 條（準據法與管轄法院）',
    paragraphs: [
      '本條款以日本法為準據法。本公司與使用者間就本服務所生之一切爭議，依訴訟標的金額，以東京地方裁判所或東京簡易裁判所為第一審專屬合意管轄法院。',
    ],
  },
  {
    id: 'contact',
    title: '第 16 條（聯絡方式）',
    paragraphs: [
      '關於本條款之詢問，請聯繫：',
      'KindWords LLC (Godo Kaisha KindWords)',
      'Email: toshiotawa@me.com',
    ],
  },
];

const iosTermsZhHant: TermsArticle[] = [
  {
    id: 'notice',
    title: '正式版本說明',
    paragraphs: [
      '備註：此繁體中文版本僅供理解之用。若解釋上有差異或文字不清楚，以日文或英文原文為法律效力準據。',
    ],
  },
  {
    id: 'application',
    title: '第 1 條（適用範圍）',
    paragraphs: [
      '本條款適用於使用者與本公司之間關於 Jazzify iOS App（以下稱「本 App」）之一切使用關係。',
      '與本 App 相關之個人資料處理，依另行公布之 iOS 版隱私權政策辦理。',
      '透過本 App 進行之購買，同時受 Apple 使用條款、App Store 規則及 Apple 所訂其他條件約束。',
    ],
  },
  {
    id: 'definitions',
    title: '第 2 條（定義）',
    paragraphs: ['本條款所用用語定義如下：'],
    points: [
      '「使用者」係指下載、瀏覽或使用本 App 之任何人。',
      '「會員」係指依本公司規定方式完成帳號註冊之人。',
      '「資料庫方案」係指本 App 內提供之基礎付費自動續訂方案；「資料庫＋課程方案」係指結合資料庫功能與課程之進階付費自動續訂方案。',
      '「內容」係指本 App 所提供之一切資訊，包括文字、音訊、圖片、影片、樂譜、資料、教材與評分結果。',
    ],
  },
  {
    id: 'registration',
    title: '第 3 條（帳號註冊）',
    paragraphs: [
      '使用者得依本公司規定方式註冊帳號。',
      '本公司若認定符合下列任一情形，得拒絕註冊，或於核准後撤銷註冊：',
    ],
    points: [
      '提交不實資訊。',
      '曾因違反本條款而受停權或其他處分。',
      '為未成年人且未取得法定代理人同意。',
      '本公司另行認定不適合註冊者。',
    ],
  },
  {
    id: 'account',
    title: '第 4 條（帳號管理）',
    paragraphs: [
      '使用者應自行負責管理其帳號資訊。',
      '使用者不得供第三方使用、出借、轉讓或變更帳號名義。',
      '因帳號管理不善或類似原因所致之損害，除本公司有故意或重大過失外，本公司概不負責。',
    ],
  },
  {
    id: 'service',
    title: '第 5 條（App 內容）',
    paragraphs: [
      '本公司提供爵士樂學習支援服務，包括教材、音訊、演奏輔助、即時評估、進度管理及相關功能。',
      '本公司得因功能改善、系統維護、法令遵循或其他理由，變更、新增、暫停或終止本 App 之全部或一部。',
    ],
  },
  {
    id: 'fees',
    title: '第 6 條（費用）',
    paragraphs: [
      '本 App 內開放新訂閱之付費方案為資料庫方案（月繳）及進階之資料庫＋課程方案（月繳），均為 App Store 自動續訂方案。年繳資料庫方案已停止受理新訂閱，僅現有年繳會員得繼續使用或改為月繳方案。',
      '各付費方案之費用以 App Store 顯示予使用者之金額為準。',
      '實際扣款金額依購買當時 App Store 之顯示為準（如有標示含稅亦同）。',
      '顯示價格可能因國家或地區、幣別、稅制、Apple 定價或其他因素而異。',
      '7 天免費試用（或同等首次優惠）僅適用於符合資格且首次訂閱資料庫＋課程方案之使用者。曾於同一訂閱群組使用過付費方案或免費試用者不具資格。資格認定與優惠條件依 Apple 判定及購買當時 App Store 顯示為準。',
    ],
  },
  {
    id: 'iap',
    title: '第 7 條（計費、續約、取消與退款）',
    paragraphs: [
      '付費方案（資料庫方案及資料庫＋課程方案，下同）之購買、計費與付款均透過 Apple App 內購買辦理。',
      '若提供免費試用，首次扣款時間、取消方式及其他條件均依 App Store 顯示及 Apple 條款為準。',
      '除非使用者主動取消，付費方案將依於 App Store 所選方案自動續約（月繳方案每月續約；現有年繳方案每年續約）。',
      '付費方案之管理、取消與計費方式依使用者之 Apple 帳號或 App Store 訂閱設定辦理。',
      '僅刪除本 App 並不會取消訂閱。',
      '是否可退款及退款程序均依 Apple 條款與作業規範辦理，本公司可能無法自行核發退款。',
      '本公司依 Apple 提供之購買驗證及其他資訊授予、延續、暫停或處理使用權限。',
    ],
  },
  {
    id: 'prohibited',
    title: '第 8 條（禁止事項）',
    paragraphs: ['使用者使用本 App 時，不得從事下列任一行為：'],
    points: [
      '違反法令或公序良俗之行為。',
      '侵害本公司或第三方之智慧財產權、名譽、信用、隱私或其他權利或利益之行為。',
      '妨礙或可能妨礙本 App 營運之行為。',
      '未經授權之存取、逆向工程、原始碼分析、弱點探測或施加過度負載。',
      '轉讓、出借、共用帳號或冒用他人身分。',
      '未經授權複製、重製、再散佈或販售本 App 或內容。',
      '將本 App 用於不法目的。',
      '其他本公司認定不適當之行為。',
    ],
  },
  {
    id: 'streaming',
    title: '第 9 條（直播與錄影）',
    paragraphs: [
      '本公司原則上允許使用者透過直播、影片上傳、錄影播放及類似方式（合稱「直播等」）使用本 App。於本條範圍內，亦允許包含付費方案內容之直播等。',
      '進行直播等時，使用者應遵守下列各項規定。',
      '如為本 App 營運所必要，本公司得因條款修訂、內容變更或其他理由限制或禁止特定直播等，並以合理方式通知使用者。',
      '關於直播等之詢問，請聯繫第 16 條所載聯絡窗口。',
    ],
    points: [
      '使用使用者本人之帳號（禁止共用、出借或冒用帳號）。',
      '不得將直播等用於未經授權複製、重製、再散佈或販售本 App 或內容。',
      '不得侵害本公司或第三方之權利。',
      '不得從事本條款禁止之任何行為。',
    ],
  },
  {
    id: 'intellectual',
    title: '第 10 條（智慧財產權）',
    paragraphs: [
      '本 App 及內容所涉之著作權、商標權及其他智慧財產權，均歸屬於本公司或合法權利人。除本公司明示許可外，使用者不得任意使用。',
    ],
  },
  {
    id: 'suspension',
    title: '第 11 條（停止使用）',
    paragraphs: [
      '若使用者違反本條款，或本公司另認為營運上有必要時，本公司得不經事前通知，限制使用者使用本 App、暫停或刪除其帳號。',
    ],
  },
  {
    id: 'disclaimer',
    title: '第 12 條（免責聲明）',
    paragraphs: [
      '本公司不保證本 App 符合使用者特定目的，亦不保證具備預期功能、準確性、有用性或持續性。',
      '因使用或無法使用本 App 所致之損害，除本公司有故意或重大過失外，本公司不負賠償責任。',
      '即使本公司依法須負損害賠償責任，除消費者契約法或其他法令不允許限制之情形外，本公司就輕過失所致損害之賠償上限，以損害發生月份之前一個月內使用者支付予本公司之相當費用金額為限。',
    ],
  },
  {
    id: 'withdrawal',
    title: '第 13 條（刪除帳號）',
    paragraphs: [
      '使用者得依本公司規定方式申請刪除帳號。',
      '刪除帳號與取消 App Store 訂閱為不同程序。',
      '若訂閱仍在有效期間內，本公司可能須待訂閱終止後始能完成帳號刪除。此時請先至「設定 → Apple ID → 訂閱項目」（或 App Store 訂閱設定）取消訂閱，再申請刪除帳號。',
    ],
  },
  {
    id: 'changes',
    title: '第 14 條（條款變更）',
    paragraphs: [
      '本公司得於必要時修訂本條款。若有重大變更，將於本 App 內、官方網站或透過其他適當方式通知使用者。',
    ],
  },
  {
    id: 'jurisdiction',
    title: '第 15 條（準據法與管轄法院）',
    paragraphs: [
      '本條款以日本法為準據法。本公司與使用者間就本 App 所生之一切爭議，依訴訟標的金額，以東京地方裁判所或東京簡易裁判所為第一審專屬合意管轄法院。',
    ],
  },
  {
    id: 'contact',
    title: '第 16 條（聯絡方式）',
    paragraphs: [
      '關於本條款之詢問，請聯繫：',
      'KindWords LLC (Godo Kaisha KindWords)',
      'Email: toshiotawa@me.com',
    ],
  },
];

const webHighlightsZhHant: string[] = [
  '若條文解釋有歧異，以日文或英文原文為法律效力準據。',
  '本服務為支援爵士樂學習的網頁平台。',
  '付費方案為資料庫（含稅 ¥2,980/月 或 $12.99/月）及資料庫＋課程（含稅 ¥5,980/月）。7 天免費試用僅限 Free 帳號首次訂閱資料庫＋課程。新訂閱在日本僅限資料庫＋課程方案，在日本以外地區僅限資料庫方案。',
  '透過 Stripe 或 Lemon Squeezy 付款並自動續約，可於下次續約前依規定方式取消。',
  '原則上允許直播與影片投稿（第 9 條），亦包含付費內容。',
];

const iosHighlightsZhHant: string[] = [
  '若條文解釋有歧異，以日文或英文原文為法律效力準據。',
  '本 App 為支援爵士樂學習的 iOS 應用程式。',
  '付費方案為資料庫（月繳）與資料庫＋課程（月繳），價格依購買時 App Store 顯示為準。',
  '計費、取消與退款均依 Apple App 內購買與 App Store 設定辦理；僅刪除 App 不會取消訂閱。',
  '原則上允許直播與影片投稿（第 9 條），亦包含付費內容。',
];


const LAST_UPDATED_IT = '1 gennaio 2027';

const webTermsIt: TermsArticle[] = [
  {
    id: 'notice',
    title: 'Nota sulla versione facente fede',
    paragraphs: [
      'Nota: questa versione italiana è fornita esclusivamente a scopo informativo per facilitare la comprensione. In caso di discrepanze o dubbi interpretativi, fanno legalmente fede le versioni originali in giapponese o inglese.',
    ],
  },
  {
    id: 'application',
    title: 'Articolo 1 (Ambito di applicazione)',
    paragraphs: [
      'I presenti Termini si applicano a tutti i rapporti tra la Società e gli utenti relativi all’utilizzo del Servizio.',
      'Regole, guide, avvisi e documenti simili pubblicati dalla Società sul Servizio costituiscono parte integrante dei presenti Termini.',
      'Il trattamento dei dati personali connesso al Servizio è disciplinato dall’Informativa sulla privacy fornita separatamente.',
    ],
  },
  {
    id: 'definitions',
    title: 'Articolo 2 (Definizioni)',
    paragraphs: ['I termini utilizzati nei presenti Termini hanno il seguente significato:'],
    points: [
      '«Utente» indica chiunque consulti, si registri o utilizzi il Servizio.',
      '«Membro» indica chi ha completato la registrazione secondo le modalità stabilite dalla Società ed è stato approvato dalla stessa.',
      '«Piano Libreria» indica il piano a pagamento base offerto dalla Società tramite il Servizio; «Piano Libreria + Lezioni» indica il piano superiore che unisce le funzioni Libreria alle lezioni personali.',
      '«Contenuti» indica tutte le informazioni fornite sul Servizio, inclusi testi, audio, immagini, video, spartiti, dati, materiali didattici e risultati di valutazione.',
    ],
  },
  {
    id: 'registration',
    title: 'Articolo 3 (Registrazione)',
    paragraphs: [
      'Chi desidera registrarsi deve presentare domanda secondo le modalità indicate dalla Società.',
      'La Società può rifiutare o revocare la registrazione dopo l’approvazione qualora ricorra uno dei seguenti casi:',
    ],
    points: [
      'Sono state fornite informazioni false.',
      'La persona è già stata soggetta a sospensione o ad altri provvedimenti per violazione dei presenti Termini.',
      'La persona è minorenne e non ha ottenuto il consenso del rappresentante legale.',
      'La Società ritiene altrimenti inopportuna la registrazione.',
    ],
  },
  {
    id: 'account',
    title: 'Articolo 4 (Gestione dell’account)',
    paragraphs: [
      'I Membri gestiscono le proprie credenziali sotto la propria responsabilità e non possono consentire a terzi l’uso, il prestito, la cessione o il cambio di intestazione dell’account.',
      'La Società non risponde dei danni derivanti da una gestione inadeguata dell’account, da errori d’uso o dall’utilizzo da parte di terzi, salvo dolo o colpa grave della Società.',
    ],
  },
  {
    id: 'service',
    title: 'Articolo 5 (Contenuto del Servizio)',
    paragraphs: [
      'La Società fornisce servizi di supporto allo studio del jazz, tra cui materiali didattici, audio, supporto esecutivo, valutazione, tracciamento dei progressi e funzionalità correlate.',
      'La Società può modificare, integrare, sospendere o interrompere tutto o parte del Servizio quando necessario per miglioramenti, manutenzione, obblighi di legge o altri motivi.',
    ],
  },
  {
    id: 'fees',
    title: 'Articolo 6 (Tariffe)',
    paragraphs: [
      'I piani a pagamento aperti alle nuove iscrizioni sono il Piano Libreria (¥2,980/mese tasse incluse o $12.99/mese) e il Piano Libreria + Lezioni (¥5,980/mese tasse incluse), in base alla valuta di fatturazione dell’account (gli abbonati mensili Stripe Libreria possono effettuare subito l’upgrade pagando la differenza proporzionale). I piani annuali (¥34,800/anno tasse incluse o $99.99/anno) sono chiusi alle nuove iscrizioni; gli abbonati annuali esistenti proseguono alle condizioni attuali fino a disdetta o passaggio al mensile. Le nuove iscrizioni sono limitate a Libreria + Lezioni in Giappone e a Libreria fuori dal Giappone.',
      'Gli utenti idonei possono usufruire di una prova gratuita di sette giorni (la «Prova») solo alla prima iscrizione al Piano Libreria + Lezioni da un account Free. Non sono idonei gli abbonamenti al solo Libreria, gli upgrade da un Piano Libreria esistente e gli utenti che hanno già utilizzato una prova gratuita.',
      'Le tariffe sono indicate nella schermata di iscrizione, nella schermata di pagamento o tramite altri mezzi stabiliti dalla Società.',
      'La Società può modificare le tariffe quando necessario, informando preventivamente gli utenti con mezzi ragionevoli circa la data di decorrenza e il contenuto della modifica.',
    ],
  },
  {
    id: 'payment',
    title: 'Articolo 7 (Pagamento, rinnovo e disdetta)',
    paragraphs: [
      'Il pagamento dei piani a pagamento (Piano Libreria e Piano Libreria + Lezioni; di seguito lo stesso) avviene tramite Stripe, Lemon Squeezy o altri fornitori di pagamento designati dalla Società.',
      'In caso di Prova, il primo addebito avviene il giorno successivo alla scadenza della Prova e il piano si rinnova automaticamente secondo la cadenza scelta (mensile ogni mese; annuale ogni anno). Se l’utente completa la disdetta secondo le modalità previste durante la Prova, non viene addebitato alcun importo.',
      'In assenza di Prova, il piano a pagamento si rinnova automaticamente dal giorno di attivazione secondo la cadenza scelta, con addebito della prima quota.',
      'Salvo disdetta completata prima della data di rinnovo successivo secondo le modalità stabilite dalla Società, il piano si rinnova alle stesse condizioni.',
      'Dopo la disdetta, l’utente può continuare a utilizzare il piano a pagamento fino alla fine del periodo già pagato.',
      'Salvo quanto previsto dalla legge, gli importi corrisposti non sono rimborsabili.',
      'I dettagli relativi a pagamento, fatturazione, rimborsi, disdetta e altre condizioni di vendita sono indicati nell’informativa ai sensi della Legge sulle Transazioni Commerciali Specifiche e nella schermata di pagamento.',
    ],
  },
  {
    id: 'prohibited',
    title: 'Articolo 8 (Comportamenti vietati)',
    paragraphs: ['Nell’utilizzare il Servizio gli utenti non devono compiere alcuna delle seguenti azioni:'],
    points: [
      'Atti contrari alla legge o all’ordine pubblico e al buon costume.',
      'Atti che violano diritti di proprietà intellettuale, reputazione, credito, privacy o altri diritti della Società o di terzi.',
      'Atti che interferiscono o possono interferire con il funzionamento del Servizio.',
      'Accesso non autorizzato, reverse engineering, analisi del codice sorgente, ricerca di vulnerabilità o sovraccarico eccessivo.',
      'Cessione, prestito, condivisione o furto d’identità di account.',
      'Copia, riproduzione, ridistribuzione o vendita non autorizzata del Servizio o dei Contenuti.',
      'Utilizzo del Servizio per scopi illeciti.',
      'Qualsiasi altra condotta ritenuta inappropriata dalla Società.',
    ],
  },
  {
    id: 'streaming',
    title: 'Articolo 9 (Streaming e registrazioni)',
    paragraphs: [
      'La Società consente in linea di principio l’uso del Servizio tramite dirette streaming, caricamento di video, trasmissioni registrate e modalità simili (collettivamente «Streaming»). Nei limiti del presente Articolo è consentito anche lo Streaming che include contenuti dei piani a pagamento.',
      'Nel realizzare Streaming, gli utenti devono rispettare ciascuna delle condizioni seguenti.',
      'Ove necessario per la gestione del Servizio, la Società può limitare o vietare specifici Streaming a seguito di modifiche dei Termini, dei Contenuti o per altri motivi, informando gli utenti con mezzi ragionevoli.',
      'Per richieste sullo Streaming contattare l’indirizzo indicato all’Articolo 16.',
    ],
    points: [
      'Utilizzare il proprio account personale (sono vietati condivisione, prestito o sostituzione di persona).',
      'Non utilizzare lo Streaming per copiare, riprodurre, ridistribuire o vendere senza autorizzazione il Servizio o i Contenuti.',
      'Non violare i diritti della Società o di terzi.',
      'Non compiere atti vietati dai presenti Termini.',
    ],
  },
  {
    id: 'intellectual',
    title: 'Articolo 10 (Proprietà intellettuale)',
    paragraphs: [
      'Diritti d’autore, marchi e altri diritti di proprietà intellettuale sul Servizio e sui Contenuti appartengono alla Società o ai legittimi titolari. Gli utenti non possono utilizzarli salvo espressa autorizzazione della Società.',
    ],
  },
  {
    id: 'suspension',
    title: 'Articolo 11 (Sospensione dell’uso)',
    paragraphs: [
      'In caso di violazione dei presenti Termini o qualora la Società lo ritenga altrimenti necessario per la gestione del Servizio, la Società può limitare l’accesso, sospendere o eliminare l’account senza preavviso.',
    ],
  },
  {
    id: 'disclaimer',
    title: 'Articolo 12 (Esclusione e limitazione di responsabilità)',
    paragraphs: [
      'La Società non garantisce che il Servizio soddisfi uno scopo specifico dell’utente né che presenti determinate funzioni, accuratezza, utilità o continuità.',
      'La Società non risponde dei danni derivanti dall’uso o dall’impossibilità di usare il Servizio, salvo dolo o colpa grave della Società.',
      'Anche qualora la Società sia tenuta al risarcimento, la responsabilità per colpa lieve è limitata all’importo complessivo pagato dall’utente alla Società nel mese immediatamente precedente a quello in cui si è verificato il danno, salvo divieto di legge.',
    ],
  },
  {
    id: 'withdrawal',
    title: 'Articolo 13 (Recesso ed eliminazione account)',
    paragraphs: [
      'I Membri possono chiudere il proprio account secondo la procedura prevista dalla Società.',
      'La disdetta di un piano a pagamento (Piano Libreria o Piano Libreria + Lezioni) e l’eliminazione dell’account possono richiedere procedure distinte.',
    ],
  },
  {
    id: 'changes',
    title: 'Articolo 14 (Modifiche ai Termini)',
    paragraphs: [
      'La Società può modificare i presenti Termini quando necessario. In caso di modifiche rilevanti, informerà gli utenti tramite il Servizio o altri mezzi adeguati.',
    ],
  },
  {
    id: 'jurisdiction',
    title: 'Articolo 15 (Legge applicabile e foro competente)',
    paragraphs: [
      'I presenti Termini sono regolati dalla legge giapponese. Tutte le controversie tra la Società e gli utenti relative al Servizio sono devolute alla competenza esclusiva in primo grado del Tribunale distrettuale di Tokyo o del Tribunale sommario di Tokyo, in base al valore della causa.',
    ],
  },
  {
    id: 'contact',
    title: 'Articolo 16 (Contatti)',
    paragraphs: [
      'Per richieste relative ai presenti Termini contattare:',
      'KindWords LLC (Godo Kaisha KindWords)',
      'Email: toshiotawa@me.com',
    ],
  },
];

const iosTermsIt: TermsArticle[] = [
  {
    id: 'notice',
    title: 'Nota sulla versione facente fede',
    paragraphs: [
      'Nota: questa versione italiana è fornita esclusivamente a scopo informativo. In caso di discrepanze o dubbi interpretativi, fanno legalmente fede le versioni originali in giapponese o inglese.',
    ],
  },
  {
    id: 'application',
    title: 'Articolo 1 (Ambito di applicazione)',
    paragraphs: [
      'I presenti Termini si applicano a tutti i rapporti tra la Società e gli utenti relativi all’utilizzo dell’App.',
      'Il trattamento dei dati personali relativo all’App è disciplinato dall’Informativa sulla privacy iOS fornita separatamente.',
      'Gli acquisti effettuati tramite l’App sono inoltre soggetti ai termini di Apple, alle regole dell’App Store e alle altre condizioni stabilite da Apple.',
    ],
  },
  {
    id: 'definitions',
    title: 'Articolo 2 (Definizioni)',
    paragraphs: ['I termini utilizzati nei presenti Termini hanno il seguente significato:'],
    points: [
      '«Utente» indica chiunque scarichi, consulti o utilizzi l’App.',
      '«Membro» indica chi ha completato la registrazione dell’account secondo le modalità stabilite dalla Società.',
      '«Piano Libreria» indica l’abbonamento mensile base con rinnovo automatico offerto nell’App; «Piano Libreria + Lezioni» indica l’abbonamento superiore che combina le funzioni Libreria con le lezioni personali.',
      '«Contenuti» indica tutte le informazioni fornite nell’App, inclusi testi, audio, immagini, video, spartiti, dati, materiali didattici e risultati di valutazione.',
    ],
  },
  {
    id: 'registration',
    title: 'Articolo 3 (Registrazione)',
    paragraphs: [
      'Gli utenti possono registrare un account secondo le modalità stabilite dalla Società.',
      'La Società può rifiutare o revocare la registrazione dopo l’approvazione qualora ricorra uno dei seguenti casi:',
    ],
    points: [
      'Sono state fornite informazioni false.',
      'La persona è già stata soggetta a sospensione o ad altri provvedimenti per violazione dei presenti Termini.',
      'La persona è minorenne e non ha ottenuto il consenso del rappresentante legale.',
      'La Società ritiene altrimenti inopportuna la registrazione.',
    ],
  },
  {
    id: 'account',
    title: 'Articolo 4 (Gestione dell’account)',
    paragraphs: [
      'Gli utenti gestiscono le proprie credenziali sotto la propria responsabilità.',
      'Gli utenti non possono consentire a terzi l’uso, il prestito, la cessione o il cambio di intestazione dell’account.',
      'La Società non risponde dei danni derivanti da una gestione inadeguata dell’account o da cause simili, salvo dolo o colpa grave della Società.',
    ],
  },
  {
    id: 'service',
    title: 'Articolo 5 (Contenuto dell’App)',
    paragraphs: [
      'La Società fornisce servizi di supporto allo studio del jazz, tra cui materiali didattici, audio, supporto esecutivo, valutazione, tracciamento dei progressi e funzionalità correlate.',
      'La Società può modificare, integrare, sospendere o interrompere tutto o parte dell’App quando necessario per miglioramenti, manutenzione, obblighi di legge o altri motivi.',
    ],
  },
  {
    id: 'fees',
    title: 'Articolo 6 (Tariffe)',
    paragraphs: [
      'I piani a pagamento aperti alle nuove iscrizioni nell’App sono il Piano Libreria (mensile) e il Piano Libreria + Lezioni (mensile), entrambi offerti come abbonamenti App Store a rinnovo automatico. Il Piano Libreria annuale è chiuso alle nuove iscrizioni; solo gli abbonati annuali esistenti possono mantenerlo o passare al piano mensile.',
      'Il prezzo di ciascun piano a pagamento è l’importo mostrato all’utente sull’App Store.',
      'L’importo addebitato segue quanto mostrato sull’App Store al momento dell’acquisto (tasse incluse ove indicato).',
      'Il prezzo mostrato può variare in base a Paese o area geografica, valuta, norme fiscali, listini Apple o altri fattori.',
      'Una prova gratuita di sette giorni (o offerta introduttiva equivalente) è disponibile solo per i primi abbonamenti idonei al Piano Libreria + Lezioni. Non sono idonei gli utenti che hanno già utilizzato un piano a pagamento o una prova gratuita nello stesso gruppo di abbonamenti. Idoneità e condizioni seguono la valutazione di Apple e quanto indicato sull’App Store al momento dell’acquisto.',
    ],
  },
  {
    id: 'iap',
    title: 'Articolo 7 (Fatturazione, rinnovo, disdetta e rimborsi)',
    paragraphs: [
      'Acquisto, fatturazione e pagamento dei piani a pagamento avvengono tramite Apple In-App Purchase.',
      'Se è prevista una prova gratuita, tempi del primo addebito, disdetta e altre condizioni seguono quanto mostrato sull’App Store e i termini di Apple.',
      'I piani a pagamento si rinnovano automaticamente secondo il piano scelto sull’App Store (mensile ogni mese; piani annuali esistenti ogni anno) salvo disdetta da parte dell’utente.',
      'Gestione, disdetta e metodi di fatturazione seguono le impostazioni dell’Apple Account o degli abbonamenti App Store.',
      'La sola eliminazione dell’App non annulla l’abbonamento.',
      'La possibilità e la procedura di rimborso seguono i termini e le procedure di Apple; la Società potrebbe non essere in grado di emettere rimborsi direttamente.',
      'La Società concede, mantiene, sospende o gestisce i diritti di accesso in base alle conferme di acquisto e alle informazioni fornite da Apple.',
    ],
  },
  {
    id: 'prohibited',
    title: 'Articolo 8 (Comportamenti vietati)',
    paragraphs: ['Nell’utilizzare l’App gli utenti non devono compiere alcuna delle seguenti azioni:'],
    points: [
      'Atti contrari alla legge o all’ordine pubblico e al buon costume.',
      'Atti che violano diritti di proprietà intellettuale, reputazione, credito, privacy o altri diritti della Società o di terzi.',
      'Atti che interferiscono o possono interferire con il funzionamento dell’App.',
      'Accesso non autorizzato, reverse engineering, analisi del codice sorgente, ricerca di vulnerabilità o sovraccarico eccessivo.',
      'Cessione, prestito, condivisione o furto d’identità di account.',
      'Copia, riproduzione, ridistribuzione o vendita non autorizzata dell’App o dei Contenuti.',
      'Utilizzo dell’App per scopi illeciti.',
      'Qualsiasi altra condotta ritenuta inappropriata dalla Società.',
    ],
  },
  {
    id: 'streaming',
    title: 'Articolo 9 (Streaming e registrazioni)',
    paragraphs: [
      'La Società consente in linea di principio l’uso dell’App tramite dirette streaming, caricamento di video, trasmissioni registrate e modalità simili (collettivamente «Streaming»). Nei limiti del presente Articolo è consentito anche lo Streaming che include contenuti dei piani a pagamento.',
      'Nel realizzare Streaming, gli utenti devono rispettare ciascuna delle condizioni seguenti.',
      'Ove necessario per la gestione dell’App, la Società può limitare o vietare specifici Streaming a seguito di modifiche dei Termini, dei Contenuti o per altri motivi, informando gli utenti con mezzi ragionevoli.',
      'Per richieste sullo Streaming contattare l’indirizzo indicato all’Articolo 16.',
    ],
    points: [
      'Utilizzare il proprio account personale (sono vietati condivisione, prestito o sostituzione di persona).',
      'Non utilizzare lo Streaming per copiare, riprodurre, ridistribuire o vendere senza autorizzazione l’App o i Contenuti.',
      'Non violare i diritti della Società o di terzi.',
      'Non compiere atti vietati dai presenti Termini.',
    ],
  },
  {
    id: 'intellectual',
    title: 'Articolo 10 (Proprietà intellettuale)',
    paragraphs: [
      'Diritti d’autore, marchi e altri diritti di proprietà intellettuale sull’App e sui Contenuti appartengono alla Società o ai legittimi titolari. Gli utenti non possono utilizzarli salvo espressa autorizzazione della Società.',
    ],
  },
  {
    id: 'suspension',
    title: 'Articolo 11 (Sospensione dell’uso)',
    paragraphs: [
      'In caso di violazione dei presenti Termini o qualora la Società lo ritenga altrimenti necessario per la gestione dell’App, la Società può limitare l’accesso, sospendere o eliminare l’account senza preavviso.',
    ],
  },
  {
    id: 'disclaimer',
    title: 'Articolo 12 (Esclusione e limitazione di responsabilità)',
    paragraphs: [
      'La Società non garantisce che l’App soddisfi uno scopo specifico dell’utente né che presenti determinate funzioni, accuratezza, utilità o continuità.',
      'La Società non risponde dei danni derivanti dall’uso o dall’impossibilità di usare l’App, salvo dolo o colpa grave della Società.',
      'Anche qualora la Società sia tenuta al risarcimento, la responsabilità per colpa lieve è limitata all’equivalente delle tariffe pagate dall’utente alla Società nel mese immediatamente precedente a quello in cui si è verificato il danno, salvo divieto di legge.',
    ],
  },
  {
    id: 'withdrawal',
    title: 'Articolo 13 (Eliminazione dell’account)',
    paragraphs: [
      'Gli utenti possono richiedere l’eliminazione dell’account secondo la procedura prevista dalla Società.',
      'L’eliminazione dell’account e la disdetta di un abbonamento App Store sono procedure distinte.',
      'Se un abbonamento è ancora attivo, la Società potrebbe non poter completare l’eliminazione dell’account fino alla sua scadenza. In tal caso annulla prima l’abbonamento in Impostazioni → Apple ID → Abbonamenti (o nelle impostazioni abbonamenti App Store), quindi richiedi l’eliminazione dell’account.',
    ],
  },
  {
    id: 'changes',
    title: 'Articolo 14 (Modifiche ai Termini)',
    paragraphs: [
      'La Società può modificare i presenti Termini quando necessario. In caso di modifiche rilevanti, informerà gli utenti nell’App, sul sito Web o con altri mezzi adeguati.',
    ],
  },
  {
    id: 'jurisdiction',
    title: 'Articolo 15 (Legge applicabile e foro competente)',
    paragraphs: [
      'I presenti Termini sono regolati dalla legge giapponese. Tutte le controversie tra la Società e gli utenti relative all’App sono devolute alla competenza esclusiva in primo grado del Tribunale distrettuale di Tokyo o del Tribunale sommario di Tokyo, in base al valore della causa.',
    ],
  },
  {
    id: 'contact',
    title: 'Articolo 16 (Contatti)',
    paragraphs: [
      'Per richieste relative ai presenti Termini contattare:',
      'KindWords LLC (Godo Kaisha KindWords)',
      'Email: toshiotawa@me.com',
    ],
  },
];

const webHighlightsIt: string[] = [
  'Nota: in caso di discrepanze, fanno legalmente fede le versioni originali in giapponese o inglese.',
  'Il Servizio è una piattaforma web dedicata allo studio del jazz.',
  'Piani: Libreria (¥2,980/mese o $12.99/mese) e Libreria + Lezioni (¥5,980/mese). La prova gratuita di 7 giorni si applica solo alla prima iscrizione a Libreria + Lezioni da un account Free. Le nuove iscrizioni sono limitate a Libreria + Lezioni in Giappone e a Libreria fuori dal Giappone.',
  'Pagamento tramite Stripe o Lemon Squeezy con rinnovo automatico. Disdetta possibile prima della scadenza successiva.',
  'Streaming e pubblicazione di video sono in linea di principio consentiti (Articolo 9), anche per contenuti a pagamento.',
];

const iosHighlightsIt: string[] = [
  'Nota: in caso di discrepanze, fanno legalmente fede le versioni originali in giapponese o inglese.',
  'L’App è un’applicazione iOS dedicata allo studio del jazz.',
  'Piani: Libreria (mensile) e Libreria + Lezioni (mensile) al prezzo mostrato sull’App Store.',
  'Fatturazione, disdetta e rimborsi seguono Apple In-App Purchase. Eliminare l’App non annulla l’abbonamento.',
  'Streaming e pubblicazione di video sono in linea di principio consentiti (Articolo 9), anche per contenuti a pagamento.',
];

const LAST_UPDATED_KO = '2027년 1월 1일';

const webTermsKo: TermsArticle[] = [
  {
    id: 'notice',
    title: '원본 버전에 대한 안내',
    paragraphs: [
      '참고: 이 한국어 버전은 이해를 돕기 위한 안내입니다. 해석상 차이가 있거나 문구가 불명확한 경우 일본어 또는 영어 원본이 법적으로 우선합니다.',
    ],
  },
  {
    id: 'application',
    title: '제1조(범위)',
    paragraphs: [
      '본 약관은 서비스 이용과 관련하여 회사와 이용자 간의 모든 관계에 적용됩니다.',
      '회사가 서비스에 게시한 규칙, 지침, 공지 및 유사한 자료는 본 약관의 일부를 구성합니다.',
      '서비스와 관련된 개인정보의 처리에는 별도로 제공된 개인정보취급방침이 적용됩니다.',
    ],
  },
  {
    id: 'definitions',
    title: '제2조(정의)',
    paragraphs: ['본 약관에서 사용되는 용어의 정의는 다음과 같습니다.'],
    points: [
      '“이용자”란 서비스를 보거나, 등록하거나, 이용하는 자를 의미합니다.',
      '“회원”이라 함은 회사가 정한 방법에 따라 등록을 완료하고 회사의 승인을 받은 자를 말합니다.',
      '“라이브러리 플랜”이란 회사가 서비스를 통해 제공하는 기본 유료 플랜을 의미하며, “라이브러리+레슨 플랜”은 라이브러리 기능과 개인 레슨을 결합한 상위 유료 플랜을 의미합니다.',
      '“콘텐츠”란 텍스트, 오디오, 이미지, 비디오, 점수, 데이터, 교재, 평가결과 등 서비스에서 제공되는 모든 정보를 의미합니다.',
    ],
  },
  {
    id: 'registration',
    title: '제3조(등록)',
    paragraphs: [
      '등록을 희망하는 자는 회사가 정한 방법에 따라 신청하여야 합니다.',
      '회사는 다음 각 호에 해당한다고 판단되는 경우 등록을 거부하거나 승인 후 등록을 취소할 수 있습니다.',
    ],
    points: [
      '잘못된 정보가 제출되었습니다.',
      '해당 개인은 이전에 본 약관 위반으로 인해 정지 또는 기타 조치를 받은 적이 있습니다.',
      '해당자가 미성년자로서 법정대리인의 동의를 받지 아니한 경우입니다.',
      '그렇지 않으면 회사는 등록이 부적절하다고 간주합니다.',
    ],
  },
  {
    id: 'account',
    title: '제4조(계정관리)',
    paragraphs: [
      '회원은 자신의 계좌정보를 자신의 책임하에 관리하여야 하며, 자신의 계좌정보를 제3자에게 이용, 대여, 양도, 명의변경을 하게 하여서는 안됩니다.',
      '회사는 계정정보의 관리 부실, 이용상의 오류, 제3자 이용 등으로 인해 발생한 손해에 대하여 회사의 고의 또는 중과실이 있는 경우를 제외하고는 책임을 지지 않습니다.',
    ],
  },
  {
    id: 'service',
    title: '제5조(서비스 내용)',
    paragraphs: [
      '회사는 교재, 음향, 연주지원, 평가, 진도관리 등 재즈학습 지원을 위한 서비스를 제공합니다.',
      '회사는 개선, 유지, 법령 준수 등의 사유로 필요한 경우 서비스의 전부 또는 일부를 변경, 추가, 중단, 중단할 수 있습니다.',
    ],
  },
  {
    id: 'fees',
    title: '제6조(수수료)',
    paragraphs: [
      '신규 가입을 위한 유료 플랜은 계정 청구 통화에 따라 라이브러리 플랜(월 세금 포함 2,980엔 또는 월 $12.99)과 상위 라이브러리 + 레슨 플랜(월 세금 포함 5,980엔)이 있습니다(기존 월간 Stripe 라이브러리 회원은 업그레이드 시 청구되는 비례 배분 차액으로 즉시 업그레이드할 수 있습니다). 연간 요금제(연간 세금 포함 34,800엔 또는 연 99.99달러)는 신규 가입이 마감됩니다. 기존 연간 구독자는 취소하거나 월간 구독으로 전환할 때까지 현재 기간을 유지합니다. 신규 가입은 일본에서는 라이브러리 + 레슨, 일본 외 지역에서는 라이브러리만 가능합니다.',
      '적격 사용자는 무료 계정에서 라이브러리 + 레슨 플랜에 처음 가입하는 경우에만 7일 무료 평가판 기간("평가판")을 부여받을 수 있습니다. 독립형 라이브러리 가입, 기존 라이브러리 플랜의 업그레이드, 이전에 무료 평가판을 사용한 사용자 및 기타 자격이 없는 사용자는 평가판을 이용할 수 없습니다.',
      '수수료는 애플리케이션 화면, 결제 화면 또는 회사가 지정한 기타 수단에 표시됩니다.',
      '회사는 필요한 경우 수수료를 변경할 수 있습니다. 이 경우 회사는 변경사항의 적용일자 및 내용을 합리적인 방법으로 사전에 이용자에게 공지합니다.',
    ],
  },
  {
    id: 'payment',
    title: '제7조(결제, 갱신 및 취소)',
    paragraphs: [
      '유료 플랜(라이브러리 플랜 및 라이브러리+레슨 플랜, 이하 동일)에 대한 결제는 Stripe, Lemon Squeezy 또는 기타 회사가 지정한 결제 대행업체를 통해 이루어집니다.',
      '평가판이 승인되면 평가판이 종료된 다음 날 첫 번째 요금이 청구되며, 가입 시 선택한 요금제에 따라 요금제가 자동으로 갱신됩니다(월간 요금제는 매월 갱신, 연간 요금제는 매년 갱신). 평가판 기간 동안 사용자가 회사가 정한 방식으로 취소를 완료하는 경우에는 수수료가 부과되지 않습니다.',
      '평가판이 부여되지 않은 경우 가입 시 선택한 요금제에 따라 사용자가 구독을 완료한 날부터 유료 요금제가 자동으로 갱신되고(월간 요금제는 매월 갱신, 연간 요금제는 매년 갱신) 그에 따라 첫 번째 요금이 부과됩니다.',
      '이용자가 다음 갱신일 이전에 회사가 정한 방법으로 해지 절차를 완료하지 않는 한, 동일한 조건으로 요금제가 갱신됩니다.',
      '취소 후에도 사용자는 이미 지불한 기간이 끝날 때까지 구독한 유료 요금제를 계속 사용할 수 있습니다.',
      '법적으로 요구되는 경우를 제외하고, 지불된 수수료는 환불되지 않습니다.',
      '지불, 청구, 환불, 취소, 기타 판매 조건에 대한 자세한 내용은 당사의 특정상거래법 공시 및 결제 화면에 기재되어 있습니다.',
    ],
  },
  {
    id: 'prohibited',
    title: '제8조(금지행위)',
    paragraphs: ['이용자는 서비스를 이용함에 있어 다음 각 호의 행위를 하여서는 안됩니다.'],
    points: [
      '법령 또는 공공질서 및 미풍양속에 위반되는 행위.',
      '회사 또는 제3자의 지적재산권, 명예, 신용, 사생활, 기타 권리나 이익을 침해하는 행위.',
      '서비스의 운영을 방해하거나 방해할 수 있는 행위.',
      '무단접근, 리버스엔지니어링, 소스코드 분석, 취약점 탐색, 과도한 부하 부과 등의 행위입니다.',
      '계정을 양도, 대여, 공유 또는 가장하는 행위.',
      '서비스 또는 콘텐츠를 무단으로 복사, 복제, 재배포 또는 판매하는 행위.',
      '불법적인 목적으로 서비스를 사용하는 행위.',
      '기타 회사가 부적절하다고 판단하는 행위.',
    ],
  },
  {
    id: 'streaming',
    title: '제9조(스트리밍 및 녹화)',
    paragraphs: [
      '회사는 일반적으로 사용자가 라이브 스트리밍, 비디오 업로드, 녹화 방송 및 이와 유사한 방법(통칭하여 "스트리밍")을 통해 서비스를 이용하는 것을 허용합니다. 유료 플랜 콘텐츠가 포함된 스트리밍도 본 조항의 범위 내에서 허용됩니다.',
      '이용자는 스트리밍 이용 시 다음 사항을 준수해야 합니다.',
      '회사는 서비스 운영에 필요한 경우 본 약관의 변경, 콘텐츠의 변경, 기타 사유로 인해 특정 스트리밍을 제한하거나 금지할 수 있습니다. 이 경우 회사는 합리적인 방법으로 이용자에게 통지합니다.',
      '스트리밍에 관한 문의사항은 제16조의 주소로 연락주시기 바랍니다.',
    ],
    points: [
      '본인의 계정을 사용합니다. (계정의 공유, 대여, 사칭은 금지됩니다.)',
      '서비스 또는 콘텐츠의 무단 복사, 복제, 재배포 또는 판매를 위해 스트리밍을 사용하지 마십시오.',
      '회사나 제3자의 권리를 침해하지 마세요.',
      '본 약관에 따라 금지된 행위에 가담하지 마십시오.',
    ],
  },
  {
    id: 'intellectual',
    title: '제10조(지식재산권)',
    paragraphs: [
      '서비스 및 콘텐츠에 대한 저작권, 상표권, 기타 지적재산권은 회사 또는 정당한 권리자에게 귀속됩니다. 이용자는 회사가 명시적으로 허용한 경우를 제외하고는 이를 사용할 수 없습니다.',
    ],
  },
  {
    id: 'suspension',
    title: '제11조(이용정지)',
    paragraphs: [
      '이용자가 본 약관을 위반하거나 기타 서비스 운영에 필요하다고 회사가 판단하는 경우, 회사는 사전 통지 없이 해당 이용자의 서비스 이용을 제한하거나 계정을 정지 또는 삭제할 수 있습니다.',
    ],
  },
  {
    id: 'disclaimer',
    title: '제12조(면책조항)',
    paragraphs: [
      '회사는 서비스가 사용자의 특정 목적을 충족하거나 기대되는 기능, 정확성, 유용성 또는 연속성을 가질 것이라고 보증하지 않습니다.',
      '회사는 회사의 고의 또는 중대한 과실이 있는 경우를 제외하고는 서비스 이용 또는 이용 불능으로 인해 발생한 손해에 대해 책임을 지지 않습니다.',
      '회사가 손해배상 책임을 지는 경우에도 경미한 과실에 대한 책임은 이용자가 손해가 발생한 달의 직전 달에 회사에 지불한 요금 총액으로 제한됩니다. 단, 소비자계약법 또는 기타 법률에 따라 그러한 제한이 허용되지 않는 경우는 제외됩니다.',
    ],
  },
  {
    id: 'withdrawal',
    title: '제13조(철회)',
    paragraphs: [
      '회원은 회사가 정한 방법에 따라 회원 탈퇴를 할 수 있습니다.',
      '유료 플랜(라이브러리 플랜 또는 라이브러리 + 레슨 플랜) 해지 및 계정 탈퇴에는 별도의 절차가 필요할 수 있습니다.',
    ],
  },
  {
    id: 'changes',
    title: '제14조(약관의 변경)',
    paragraphs: [
      '회사는 필요한 경우 본 약관을 변경할 수 있습니다. 중요한 변경사항이 있는 경우 회사는 서비스 또는 기타 적절한 수단을 통해 이용자에게 통지합니다.',
    ],
  },
  {
    id: 'jurisdiction',
    title: '제15조(준거법 및 재판관할)',
    paragraphs: [
      '본 약관은 일본법의 적용을 받습니다. 본 서비스와 관련하여 회사와 이용자 간에 발생한 모든 분쟁은 분쟁 금액에 따라 도쿄지방법원 또는 도쿄간이법원을 1심 전속적 관할법원으로 합니다.',
    ],
  },
  {
    id: 'contact',
    title: '제16조(연락처)',
    paragraphs: [
      '본 약관에 관한 문의사항은 다음 연락처로 문의하십시오.',
      'KindWords LLC (Godo Kaisha KindWords)',
      'Email: toshiotawa@me.com',
    ],
  },
];

const iosTermsKo: TermsArticle[] = [
  {
    id: 'notice',
    title: '원본 버전에 대한 안내',
    paragraphs: [
      '참고: 이 한국어 버전은 이해를 돕기 위한 안내입니다. 해석상 차이가 있거나 문구가 불명확한 경우 일본어 또는 영어 원본이 법적으로 우선합니다.',
    ],
  },
  {
    id: 'application',
    title: '제1조(범위)',
    paragraphs: [
      '본 약관은 앱 사용과 관련하여 회사와 사용자 간의 모든 관계에 적용됩니다.',
      '앱과 관련된 개인정보 처리에는 별도로 제공되는 iOS 개인정보 보호정책이 적용됩니다.',
      '앱을 통한 구매에는 Apple의 이용 약관, App Store 규칙 및 Apple이 정한 기타 조건도 적용됩니다.',
    ],
  },
  {
    id: 'definitions',
    title: '제2조(정의)',
    paragraphs: ['본 약관에서 사용되는 용어의 정의는 다음과 같습니다.'],
    points: [
      '“사용자”란 앱을 다운로드하거나 보거나 사용하는 모든 사람을 의미합니다.',
      '“회원”이라 함은 회사가 정한 방법에 따라 계정등록을 완료한 자를 말합니다.',
      '"라이브러리 플랜"은 앱 내에서 제공되는 기본 유료 자동 갱신 구독을 의미하고, "라이브러리 + 레슨 플랜"은 라이브러리 기능과 개인 레슨을 결합한 상위 계층의 유료 자동 갱신 구독을 의미합니다.',
      '“콘텐츠”란 텍스트, 오디오, 이미지, 비디오, 점수, 데이터, 교재, 평가 결과 등 앱에서 제공되는 모든 정보를 의미합니다.',
    ],
  },
  {
    id: 'registration',
    title: '제3조(등록)',
    paragraphs: [
      '이용자는 회사가 정한 방법에 따라 계정을 등록할 수 있습니다.',
      '회사는 다음 각 호에 해당한다고 판단되는 경우 등록을 거부하거나 승인 후 등록을 취소할 수 있습니다.',
    ],
    points: [
      '잘못된 정보가 제출되었습니다.',
      '해당 개인은 이전에 본 약관 위반으로 인해 정지 또는 기타 조치를 받은 적이 있습니다.',
      '해당자가 미성년자로서 법정대리인의 동의를 받지 아니한 경우입니다.',
      '그렇지 않으면 회사는 등록이 부적절하다고 간주합니다.',
    ],
  },
  {
    id: 'account',
    title: '제4조(계정관리)',
    paragraphs: [
      '사용자는 자신의 책임하에 자신의 계정 정보를 관리해야 합니다.',
      '이용자는 자신의 계좌를 제3자에게 이용, 대여, 양도, 명의변경을 하게 하여서는 안됩니다.',
      '회사는 회사 측의 고의 또는 중대한 과실이 있는 경우를 제외하고는 계정 정보의 부적절한 관리 또는 이와 유사한 사유로 인해 발생한 손해에 대해 책임을 지지 않습니다.',
    ],
  },
  {
    id: 'service',
    title: '제5조(앱 콘텐츠)',
    paragraphs: [
      '회사는 교재, 음향, 연주지원, 평가, 진도관리 등 재즈학습 지원을 위한 서비스를 제공합니다.',
      '회사는 개선, 유지 관리, 법규 준수 또는 기타 이유로 필요한 경우 앱의 전부 또는 일부를 변경, 추가, 정지 또는 중단할 수 있습니다.',
    ],
  },
  {
    id: 'fees',
    title: '제6조(수수료)',
    paragraphs: [
      '앱에서 신규 가입을 위해 열려 있는 유료 플랜은 라이브러리 플랜(월간)과 더 높은 등급의 라이브러리 + 레슨 플랜(월간)이며, 둘 다 자동 갱신 App Store 구독으로 제공됩니다. 연간 라이브러리 플랜은 신규 가입이 종료됩니다. 기존 연간 가입자만 이를 계속하거나 월간 요금제로 전환할 수 있습니다.',
      '각 유료 플랜의 수수료는 App Store에서 사용자에게 표시되는 금액입니다.',
      '청구되는 금액은 구매 시 App Store 표시에 따릅니다(표시된 경우 세금 포함).',
      '표시되는 가격은 국가나 지역, 통화, 세금 규정, Apple 가격 또는 기타 요인에 따라 다를 수 있습니다.',
      '7일 무료 평가판(또는 이에 상응하는 입문 제안)은 라이브러리 + 레슨 플랜에 자격을 갖춘 최초 가입자에게만 제공됩니다. 이전에 동일한 구독 그룹에서 유료 요금제 또는 무료 평가판을 사용한 사용자는 대상에서 제외됩니다. 자격 및 제안 조건은 Apple의 결정과 구매 당시 App Store 디스플레이를 따릅니다.',
    ],
  },
  {
    id: 'iap',
    title: '제7조(청구, 갱신, 취소 및 환불)',
    paragraphs: [
      '유료 플랜(라이브러리 플랜, 라이브러리+레슨 플랜, 이하 동일)의 구매, 청구, 결제는 Apple In-App 구매를 통해 이루어집니다.',
      '무료 평가판이 제공되는 경우 첫 번째 청구 시점, 취소 및 기타 조건은 App Store 표시 및 Apple 약관을 따릅니다. 평가판 기간 동안 취소하면 Apple의 설명에 따라 요금이 부과되지 않을 수 있습니다.',
      '유료 요금제는 사용자가 취소하지 않는 한 App Store에서 선택한 요금제에 따라 자동으로 갱신됩니다(월간 요금제는 매월 갱신, 기존 연간 요금제는 매년 갱신).',
      '유료 요금제의 관리, 취소, 청구 방법은 사용자의 Apple 계정 또는 App Store 구독 설정을 따릅니다.',
      '앱을 삭제하는 것만으로는 구독이 취소되지 않습니다.',
      '환불 가능 여부 및 절차는 Apple의 약관 및 운영을 따릅니다. 회사는 자체적으로 환불을 처리하지 못할 수도 있습니다.',
      '회사는 Apple이 제공한 구매 확인 및 기타 정보를 기반으로 권한을 부여, 지속, 정지 또는 기타 방식으로 처리합니다.',
    ],
  },
  {
    id: 'prohibited',
    title: '제8조(금지행위)',
    paragraphs: ['이용자는 앱을 이용할 때 다음 각 호의 행위를 하여서는 안 됩니다.'],
    points: [
      '법령 또는 공공질서 및 미풍양속에 위반되는 행위.',
      '회사 또는 제3자의 지적재산권, 명예, 신용, 사생활, 기타 권리나 이익을 침해하는 행위.',
      '앱의 운영을 방해하거나 방해할 수 있는 행위.',
      '무단접근, 리버스엔지니어링, 소스코드 분석, 취약점 탐색, 과도한 부하 부과 등의 행위입니다.',
      '계정을 양도, 대여, 공유 또는 가장하는 행위.',
      '앱 또는 콘텐츠의 무단 복사, 복제, 재배포 또는 판매.',
      '불법적인 목적으로 앱을 사용하는 행위.',
      '기타 회사가 부적절하다고 판단하는 행위.',
    ],
  },
  {
    id: 'streaming',
    title: '제9조(스트리밍 및 녹화)',
    paragraphs: [
      '회사는 일반적으로 사용자가 라이브 스트리밍, 비디오 업로드, 녹화된 방송 및 유사한 방법(통칭하여 "스트리밍")을 통해 앱을 사용하는 것을 허용합니다. 유료 플랜 콘텐츠가 포함된 스트리밍도 본 조항의 범위 내에서 허용됩니다.',
      '이용자는 스트리밍 이용 시 다음 사항을 준수해야 합니다.',
      '회사는 앱 운영에 필요한 경우 본 약관의 변경, 콘텐츠의 변경, 기타 사유로 인해 특정 스트리밍을 제한하거나 금지할 수 있습니다. 이 경우 회사는 합리적인 방법으로 이용자에게 통지합니다.',
      '스트리밍에 관한 문의사항은 제16조의 주소로 연락주시기 바랍니다.',
    ],
    points: [
      '본인의 계정을 사용합니다. (계정의 공유, 대여, 사칭은 금지됩니다.)',
      '앱이나 콘텐츠의 무단 복사, 복제, 재배포 또는 판매를 위해 스트리밍을 사용하지 마십시오.',
      '회사나 제3자의 권리를 침해하지 마세요.',
      '본 약관에 따라 금지된 행위에 가담하지 마십시오.',
    ],
  },
  {
    id: 'intellectual',
    title: '제10조(지식재산권)',
    paragraphs: [
      '앱 및 콘텐츠에 대한 저작권, 상표권, 기타 지적재산권은 회사 또는 적법한 권리자에게 귀속됩니다. 이용자는 회사가 명시적으로 허용한 경우를 제외하고는 이를 사용할 수 없습니다.',
    ],
  },
  {
    id: 'suspension',
    title: '제11조(이용정지)',
    paragraphs: [
      '이용자가 본 약관을 위반하거나, 회사가 앱 운영에 필요하다고 판단하는 경우, 회사는 사전 통지 없이 해당 이용자의 앱 이용을 제한하거나 계정을 정지 또는 삭제할 수 있습니다.',
    ],
  },
  {
    id: 'disclaimer',
    title: '제12조(면책조항)',
    paragraphs: [
      '회사는 앱이 사용자의 특정 목적을 충족하거나 기대되는 기능, 정확성, 유용성 또는 연속성을 가질 것이라고 보증하지 않습니다.',
      '회사는 회사 측의 고의 또는 중대한 과실이 있는 경우를 제외하고 앱의 사용 또는 사용 불가로 인해 발생한 손해에 대해 책임을 지지 않습니다.',
      '회사가 손해배상 책임을 지는 경우에도 경미한 과실에 대한 책임은 소비자 계약법 또는 기타 법률에 따라 그러한 제한이 허용되지 않는 경우를 제외하고, 손해가 발생한 달의 직전 달에 사용자가 회사에 지불한 요금에 해당하는 금액으로 제한됩니다.',
    ],
  },
  {
    id: 'withdrawal',
    title: '제13조(계정 삭제)',
    paragraphs: [
      '이용자는 회사가 정한 방법에 따라 계정 삭제를 요청할 수 있습니다.',
      '계정 삭제와 App Store 구독 취소는 별도의 절차입니다.',
      '구독이 아직 활성 상태인 경우 회사는 구독이 더 이상 활성화되지 않을 때까지 계정 삭제를 완료하지 못할 수 있습니다. 이 경우 먼저 설정 → Apple ID → 구독(또는 App Store 구독 설정)에서 구독을 취소한 후 계정 삭제를 요청하세요.',
    ],
  },
  {
    id: 'changes',
    title: '제14조(약관의 변경)',
    paragraphs: [
      '회사는 필요한 경우 본 약관을 변경할 수 있습니다. 중요한 변경 사항이 있는 경우 회사는 앱 내, 웹사이트 또는 기타 적절한 방법을 통해 사용자에게 알립니다.',
    ],
  },
  {
    id: 'jurisdiction',
    title: '제15조(준거법 및 재판관할)',
    paragraphs: [
      '본 약관은 일본법의 적용을 받습니다. 본 앱과 관련하여 당사와 이용자 간에 발생한 모든 분쟁은 분쟁 금액에 따라 도쿄지방법원 또는 도쿄간이법원을 1심 전속적 관할법원으로 합니다.',
    ],
  },
  {
    id: 'contact',
    title: '제16조(연락처)',
    paragraphs: [
      '본 약관에 관한 문의사항은 다음 연락처로 문의하십시오.',
      'KindWords LLC (Godo Kaisha KindWords)',
      'Email: toshiotawa@me.com',
    ],
  },
];

const webHighlightsKo: string[] = [
  '서비스는 재즈 학습 지원을 위한 웹 기반 플랫폼입니다.',
  '유료 플랜은 라이브러리(세금 포함 월 2,980엔 또는 월 $12.99) 및 라이브러리 + 레슨(세금 포함 월 5,980엔)입니다. 7일 무료 평가판은 무료 계정에서 적격한 최초 라이브러리 + 레슨 등록에만 적용됩니다(라이브러리에서 업그레이드하거나 이전에 사용한 경우에는 사용할 수 없음). 연간 요금제는 신규 가입이 종료됩니다. 기존 연간 구독자는 취소하거나 월간 구독으로 전환할 때까지 활성 상태로 유지됩니다. 신규 가입은 일본에서는 라이브러리 + 레슨, 일본 외 지역에서는 라이브러리만 가능합니다.',
  '결제는 Stripe, Lemon Squeezy 또는 기타 지정된 프로세서를 통해 처리됩니다. 평가판 사용 후 월간 요금제는 매달 갱신되고 연간 요금제는 매년 갱신됩니다. 지시에 따라 다음 갱신 전에 취소하세요.',
  '유료 플랜 콘텐츠를 포함하여 라이브 스트리밍 및 비디오 업로드는 일반적으로 허용됩니다(9조).',
  '금지된 행위, 면책조항 및 개인 데이터 처리에는 본 약관 및 개인정보 보호정책이 적용됩니다.',
];

const iosHighlightsKo: string[] = [
  '해당 앱은 재즈 학습 지원을 위한 iOS 애플리케이션입니다.',
  '유료 플랜은 라이브러리(월간)과 더 높은 등급의 라이브러리 + 레슨(월간)입니다. 가격은 구매 시점의 App Store 표시를 따릅니다(연간 라이브러리 플랜은 신규 가입 시 종료됩니다. 기존 연간 구독자는 계속하거나 월간 구독으로 전환할 수 있습니다). 7일 무료 평가판은 적격한 최초 라이브러리 + 레슨 등록에만 적용됩니다(구독 그룹에 대한 Apple의 자격 규칙이 적용됨).',
  '청구, 취소 및 환불은 Apple In-App 구매 및 App Store 설정을 따릅니다. 앱을 삭제해도 구독이 취소되지는 않습니다.',
  '유료 플랜 콘텐츠를 포함하여 라이브 스트리밍 및 비디오 업로드는 일반적으로 허용됩니다(9조).',
  '개인정보는 iOS 개인정보 보호정책에 따라 처리됩니다.',
];
const iosTermsFr: TermsArticle[] = [
  {
    id: 'notice',
    title: 'Note relative à la version faisant foi',
    paragraphs: [
      'Note : cette version française est fournie à titre indicatif. En cas de divergence ou de doute, les versions originales japonaise ou anglaise font juridiquement foi.',
    ],
  },
  {
    id: 'application',
    title: 'Article 1 (Champ d’application)',
    paragraphs: [
      'Les présentes Conditions régissent l’utilisation de l’application iOS Jazzify. Les achats intégrés sont également soumis aux conditions d’Apple et de l’App Store.',
    ],
  },
  {
    id: 'definitions',
    title: 'Article 2 (Définitions)',
    paragraphs: ['« Utilisateur », « Membre », « Plan Bibliothèque », « Plan Bibliothèque + Leçons » et « Contenu » désignent respectivement toute personne utilisant l’app, tout compte inscrit, les deux abonnements mensuels auto-renouvelables et l’ensemble des ressources fournies.'],
  },
  {
    id: 'registration',
    title: 'Article 3 (Inscription)',
    paragraphs: ['La Société peut refuser ou annuler une inscription en cas d’informations inexactes, de suspension antérieure ou d’absence d’accord parental pour un mineur.'],
  },
  {
    id: 'account',
    title: 'Article 4 (Gestion du compte)',
    paragraphs: ['Les utilisateurs gèrent leurs identifiants sous leur responsabilité et s’interdisent de céder ou partager leur compte.'],
  },
  {
    id: 'service',
    title: 'Article 5 (Contenu de l’app)',
    paragraphs: ['La Société peut modifier, suspendre ou interrompre tout ou partie de l’app pour maintenance, amélioration ou conformité légale.'],
  },
  {
    id: 'fees',
    title: 'Article 6 (Tarifs)',
    paragraphs: [
      'Les abonnements ouverts sont Bibliothèque (mensuel) et Bibliothèque + Leçons (mensuel), au tarif affiché dans l’App Store lors de l’achat. L’essai gratuit de 7 jours s’applique uniquement à la première souscription éligible à Bibliothèque + Leçons selon les règles d’Apple.',
    ],
  },
  {
    id: 'iap',
    title: 'Article 7 (Facturation, renouvellement et remboursements)',
    paragraphs: [
      'La facturation et la gestion des abonnements passent par Apple In-App Purchase et les réglages de votre compte Apple. Supprimer l’app ne résilie pas l’abonnement. Les remboursements suivent exclusivement la politique d’Apple.',
    ],
  },
  {
    id: 'prohibited',
    title: 'Article 8 (Comportements interdits)',
    paragraphs: ['Toute infraction légale, perturbation, rétro-ingénierie, partage de compte ou copie/revente non autorisée du Contenu est interdite.'],
  },
  {
    id: 'streaming',
    title: 'Article 9 (Streaming et enregistrement)',
    paragraphs: ['Les diffusions et vidéos de l’app sont en principe autorisées avec votre propre compte, sous réserve de respecter les droits des tiers et les présentes Conditions.'],
  },
  {
    id: 'intellectual',
    title: 'Article 10 (Propriété intellectuelle)',
    paragraphs: ['Tous les droits sur l’app et le Contenu appartiennent à la Société ou à leurs titulaires légitimes.'],
  },
  {
    id: 'suspension',
    title: 'Article 11 (Suspension)',
    paragraphs: ['La Société peut restreindre l’accès ou supprimer le compte sans préavis en cas de violation.'],
  },
  {
    id: 'disclaimer',
    title: 'Article 12 (Limitation de responsabilité)',
    paragraphs: ['Hors faute intentionnelle ou lourde, la responsabilité pour faute légère est limitée aux frais versés au cours du mois précédent, dans la limite prévue par la loi.'],
  },
  {
    id: 'withdrawal',
    title: 'Article 13 (Suppression du compte)',
    paragraphs: ['La suppression du compte et la résiliation de l’abonnement App Store sont deux démarches distinctes. Veuillez d’abord annuler tout abonnement actif dans Réglages → Identifiant Apple → Abonnements.'],
  },
  {
    id: 'changes',
    title: 'Article 14 (Modifications)',
    paragraphs: ['La Société informera les utilisateurs de toute modification importante dans l’app ou sur son site.'],
  },
  {
    id: 'jurisdiction',
    title: 'Article 15 (Droit applicable et juridiction)',
    paragraphs: ['Les présentes Conditions sont régies par le droit japonais. Compétence exclusive du Tribunal de district de Tokyo ou du Tribunal sommaire de Tokyo.'],
  },
  {
    id: 'contact',
    title: 'Article 16 (Contact)',
    paragraphs: ['KindWords LLC (Godo Kaisha KindWords)', 'E-mail : toshiotawa@me.com'],
  },
];

const webHighlightsFr: string[] = [
  'Note : en cas de divergence, les versions originales japonaise ou anglaise font juridiquement foi.',
  'Le Service est une plateforme web dédiée à l’apprentissage du jazz.',
  'Offres : Bibliothèque (¥2,980/mois ou $12.99/mois) et Bibliothèque + Leçons (¥5,980/mois). L’essai de 7 jours concerne uniquement la première souscription à Bibliothèque + Leçons depuis Free. Les nouvelles souscriptions sont limitées à Bibliothèque + Leçons au Japon et à Bibliothèque hors du Japon.',
  'Paiement via Stripe ou Lemon Squeezy avec renouvellement automatique. Résiliation possible avant la prochaine échéance.',
  'Streaming et vidéos en principe autorisés (Article 9).',
];

const iosHighlightsFr: string[] = [
  'Note : en cas de divergence, les versions originales japonaise ou anglaise font juridiquement foi.',
  'L’app est une application iOS pour apprendre le jazz.',
  'Offres : Bibliothèque (mensuel) et Bibliothèque + Leçons (mensuel) au prix affiché dans l’App Store.',
  'Facturation, résiliation et remboursements via Apple In-App Purchase. Supprimer l’app ne résilie pas l’abonnement.',
  'Streaming et vidéos en principe autorisés (Article 9).',
];

const LAST_UPDATED_ES = '1 de enero de 2027';

const webTermsEs: TermsArticle[] = [
  {
    id: 'notice',
    title: 'Nota sobre la versión vinculante',
    paragraphs: [
      'Nota: esta versión en español es orientativa. Si hay diferencias de interpretación o texto poco claro, prevalecen los originales en japonés o inglés.',
    ],
  },
  {
    id: 'application',
    title: 'Artículo 1 (Ámbito de aplicación)',
    paragraphs: [
      'Estos Términos se aplican a todas las relaciones entre la Compañía y los usuarios relativas al uso del Servicio.',
      'Las normas, guías, avisos y materiales similares publicados por la Compañía en el Servicio forman parte de estos Términos.',
      'El tratamiento de datos personales relacionado con el Servicio se rige por la Política de privacidad proporcionada por separado.',
    ],
  },
  {
    id: 'definitions',
    title: 'Artículo 2 (Definiciones)',
    paragraphs: ['Los términos utilizados en estos Términos se definen de la siguiente manera:'],
    points: [
      '«Usuario» significa cualquier persona que consulte, se registre o utilice el Servicio.',
      '«Miembro» significa quien completa el registro según el procedimiento establecido por la Compañía y obtiene su aprobación.',
      '«Plan Biblioteca» significa el plan de pago básico ofrecido por la Compañía a través del Servicio, y «Plan Biblioteca + Lecciones» significa el plan superior que combina las funciones Biblioteca con lecciones personales.',
      '«Contenido» significa toda la información proporcionada en el Servicio, incluidos textos, audios, imágenes, vídeos, partituras, datos, materiales didácticos y resultados de evaluación.',
    ],
  },
  {
    id: 'registration',
    title: 'Artículo 3 (Registro)',
    paragraphs: [
      'Quienes deseen registrarse deberán solicitarlo mediante el procedimiento establecido por la Compañía.',
      'La Compañía podrá rechazar el registro o cancelarlo tras su aprobación si determina que concurre alguno de los siguientes supuestos:',
    ],
    points: [
      'Se proporcionó información falsa.',
      'La persona ha estado previamente sujeta a suspensión u otras medidas por incumplimiento de estos Términos.',
      'La persona es menor de edad y no cuenta con el consentimiento de su representante legal.',
      'La Compañía considera por cualquier otro motivo que el registro no es apropiado.',
    ],
  },
  {
    id: 'account',
    title: 'Artículo 4 (Gestión de la cuenta)',
    paragraphs: [
      'Los Miembros gestionarán la información de su cuenta bajo su propia responsabilidad y no permitirán que terceros la utilicen, ni la prestarán, transferirán o cambiarán de titular.',
      'La Compañía no será responsable de los daños derivados de una gestión inadecuada de la cuenta, errores de uso o uso por parte de terceros, salvo dolo o negligencia grave de la Compañía.',
    ],
  },
  {
    id: 'service',
    title: 'Artículo 5 (Contenido del Servicio)',
    paragraphs: [
      'La Compañía ofrece servicios de apoyo al aprendizaje de jazz, incluidos materiales didácticos, audio, apoyo a la interpretación, evaluación, seguimiento del progreso y funciones relacionadas.',
      'La Compañía podrá modificar, ampliar, suspender o interrumpir todo o parte del Servicio cuando sea necesario por mejoras, mantenimiento, cumplimiento legal u otros motivos.',
    ],
  },
  {
    id: 'fees',
    title: 'Artículo 6 (Tarifas)',
    paragraphs: [
      'Los planes de pago abiertos a nuevas altas son el Plan Biblioteca (¥2,980/mes impuestos incluidos o $12.99/mes) y el Plan Biblioteca + Lecciones (¥5,980/mes impuestos incluidos), según la divisa de facturación de la cuenta (los suscriptores mensuales de Stripe Biblioteca pueden actualizar de inmediato abonando la diferencia prorrateada). Los planes anuales (¥34,800/año impuestos incluidos o $99.99/año) están cerrados a nuevas altas; los suscriptores anuales existentes continúan bajo sus condiciones actuales hasta que cancelen o cambien al plan mensual. Las nuevas altas se limitan a Biblioteca + Lecciones en Japón y a Biblioteca fuera de Japón.',
      'Los usuarios elegibles pueden recibir una prueba gratuita de siete días (la «Prueba») únicamente al suscribirse por primera vez al Plan Biblioteca + Lecciones desde una cuenta Free. No califican las altas al plan Biblioteca individual, las actualizaciones desde un Plan Biblioteca existente ni los usuarios que ya hayan utilizado una prueba gratuita.',
      'Las tarifas se muestran en la pantalla de suscripción, en la pantalla de pago o por otros medios indicados por la Compañía.',
      'La Compañía podrá modificar las tarifas cuando sea necesario, notificando previamente a los usuarios por medios razonables la fecha de entrada en vigor y el contenido del cambio.',
    ],
  },
  {
    id: 'payment',
    title: 'Artículo 7 (Pago, renovación y cancelación)',
    paragraphs: [
      'El pago de los planes de pago (Plan Biblioteca y Plan Biblioteca + Lecciones; en adelante lo mismo) se realizará mediante Stripe, Lemon Squeezy u otros procesadores de pago designados por la Compañía.',
      'Si se concede una Prueba, el primer cobro se realiza al día siguiente de finalizar la Prueba y el plan se renueva automáticamente según la modalidad elegida (los planes mensuales cada mes; los anuales cada año). Si el usuario cancela según el procedimiento establecido durante la Prueba, no se realizará ningún cobro.',
      'Si no se concede Prueba, el plan de pago se renueva automáticamente desde el día de la suscripción según el plan elegido, realizándose el primer cobro en consecuencia.',
      'Salvo que el usuario complete la cancelación antes de la siguiente fecha de renovación conforme al procedimiento establecido, el plan se renovará en las mismas condiciones.',
      'Tras cancelar, el usuario podrá seguir utilizando el plan de pago hasta el final del periodo ya abonado.',
      'Salvo cuando lo exija la ley, las tarifas abonadas no son reembolsables.',
      'Los detalles sobre pagos, facturación, reembolsos, cancelación y demás condiciones de venta constan en el aviso conforme a la Ley de Transacciones Comerciales Específicas y en la pantalla de pago.',
    ],
  },
  {
    id: 'prohibited',
    title: 'Artículo 8 (Conductas prohibidas)',
    paragraphs: ['Los usuarios no deberán realizar ninguna de las siguientes acciones al utilizar el Servicio:'],
    points: [
      'Actos que infrinjan las leyes o el orden público y las buenas costumbres.',
      'Actos que vulneren los derechos de propiedad intelectual, reputación, crédito, privacidad u otros derechos o intereses de la Compañía o de terceros.',
      'Actos que interfieran o puedan interferir en el funcionamiento del Servicio.',
      'Acceso no autorizado, ingeniería inversa, análisis de código fuente, búsqueda de vulnerabilidades o generación de carga excesiva.',
      'Transferencia, préstamo, uso compartido o suplantación de cuentas.',
      'Copia, reproducción, redistribución o venta no autorizada del Servicio o del Contenido.',
      'Uso del Servicio con fines ilícitos.',
      'Cualquier otra conducta que la Compañía considere inapropiada.',
    ],
  },
  {
    id: 'streaming',
    title: 'Artículo 9 (Retransmisión y grabación)',
    paragraphs: [
      'La Compañía permite en principio que los usuarios utilicen el Servicio mediante retransmisiones en directo, publicación de vídeos, grabaciones y medios similares (conjuntamente, «Streaming»). El Streaming que incluya contenido de planes de pago también está permitido dentro del alcance de este Artículo.',
      'Al realizar Streaming, los usuarios deberán cumplir cada una de las siguientes condiciones.',
      'Si resulta necesario para el funcionamiento del Servicio, la Compañía podrá restringir o prohibir determinados Streamings debido a cambios en estos Términos, cambios en el Contenido u otros motivos, notificándolo por medios razonables.',
      'Para consultas sobre Streaming, contacta con la dirección del Artículo 16.',
    ],
    points: [
      'Utilizar la propia cuenta del usuario (se prohíbe compartir, prestar o suplantar cuentas).',
      'No utilizar el Streaming para copiar, reproducir, redistribuir o vender sin autorización el Servicio o el Contenido.',
      'No infringir los derechos de la Compañía ni de terceros.',
      'No realizar conductas prohibidas por estos Términos.',
    ],
  },
  {
    id: 'intellectual',
    title: 'Artículo 10 (Propiedad intelectual)',
    paragraphs: [
      'Los derechos de autor, marcas comerciales y demás derechos de propiedad intelectual sobre el Servicio y el Contenido pertenecen a la Compañía o a sus titulares legítimos. Los usuarios no podrán utilizarlos salvo autorización expresa de la Compañía.',
    ],
  },
  {
    id: 'suspension',
    title: 'Artículo 11 (Suspensión del uso)',
    paragraphs: [
      'Si un usuario incumple estos Términos o si la Compañía lo considera necesario para el funcionamiento del Servicio, podrá restringir el uso, suspender o eliminar la cuenta sin previo aviso.',
    ],
  },
  {
    id: 'disclaimer',
    title: 'Artículo 12 (Exención y limitación de responsabilidad)',
    paragraphs: [
      'La Compañía no garantiza que el Servicio cumpla un fin concreto del usuario ni que disponga de funciones, precisión, utilidad o continuidad determinadas.',
      'La Compañía no será responsable de los daños derivados del uso o imposibilidad de uso del Servicio, salvo dolo o negligencia grave de la Compañía.',
      'Incluso si la Compañía resultara responsable de daños, la responsabilidad por negligencia leve se limitará al importe total de las tarifas abonadas por el usuario a la Compañía en el mes inmediatamente anterior al mes en que ocurrió el daño, salvo que la ley prohíba dicha limitación.',
    ],
  },
  {
    id: 'withdrawal',
    title: 'Artículo 13 (Baja de la cuenta)',
    paragraphs: [
      'Los Miembros pueden darse de baja siguiendo el procedimiento establecido por la Compañía.',
      'La cancelación de un plan de pago (Plan Biblioteca o Plan Biblioteca + Lecciones) y la baja de la cuenta pueden requerir trámites separados.',
    ],
  },
  {
    id: 'changes',
    title: 'Artículo 14 (Cambios en los Términos)',
    paragraphs: [
      'La Compañía podrá modificar estos Términos cuando sea necesario. En caso de cambios importantes, lo notificará a través del Servicio o por otros medios adecuados.',
    ],
  },
  {
    id: 'jurisdiction',
    title: 'Artículo 15 (Legislación aplicable y jurisdicción)',
    paragraphs: [
      'Estos Términos se rigen por las leyes de Japón. Todas las controversias entre la Compañía y los usuarios relativas al Servicio se someterán a la jurisdicción exclusiva en primera instancia del Tribunal de Distrito de Tokio o del Tribunal Sumario de Tokio, según la cuantía.',
    ],
  },
  {
    id: 'contact',
    title: 'Artículo 16 (Contacto)',
    paragraphs: [
      'Para consultas sobre estos Términos, contacta con:',
      'KindWords LLC (Godo Kaisha KindWords)',
      'Correo electrónico: toshiotawa@me.com',
    ],
  },
];

const iosTermsEs: TermsArticle[] = [
  {
    id: 'notice',
    title: 'Nota sobre la versión vinculante',
    paragraphs: [
      'Nota: esta versión en español es orientativa. Si hay diferencias de interpretación o texto poco claro, prevalecen los originales en japonés o inglés.',
    ],
  },
  {
    id: 'application',
    title: 'Artículo 1 (Ámbito de aplicación)',
    paragraphs: [
      'Estos Términos se aplican a todas las relaciones entre la Compañía y los usuarios relativas al uso de la App.',
      'El tratamiento de datos personales relacionado con la App se rige por la Política de privacidad de iOS proporcionada por separado.',
      'Las compras realizadas mediante la App también están sujetas a los términos de uso de Apple, las reglas de la App Store y demás condiciones establecidas por Apple.',
    ],
  },
  {
    id: 'definitions',
    title: 'Artículo 2 (Definiciones)',
    paragraphs: ['Los términos utilizados en estos Términos se definen de la siguiente manera:'],
    points: [
      '«Usuario» significa cualquier persona que descargue, consulte o utilice la App.',
      '«Miembro» significa quien ha completado el registro de cuenta según el procedimiento establecido por la Compañía.',
      '«Plan Biblioteca» significa la suscripción básica de pago con renovación automática ofrecida en la App, y «Plan Biblioteca + Lecciones» significa la suscripción superior que combina las funciones Biblioteca con lecciones personales.',
      '«Contenido» significa toda la información proporcionada en la App, incluidos textos, audios, imágenes, vídeos, partituras, datos, materiales didácticos y resultados de evaluación.',
    ],
  },
  {
    id: 'registration',
    title: 'Artículo 3 (Registro)',
    paragraphs: [
      'Los usuarios pueden registrar una cuenta según el procedimiento establecido por la Compañía.',
      'La Compañía podrá rechazar el registro o cancelarlo tras su aprobación si determina que concurre alguno de los siguientes supuestos:',
    ],
    points: [
      'Se proporcionó información falsa.',
      'La persona ha estado previamente sujeta a suspensión u otras medidas por incumplimiento de estos Términos.',
      'La persona es menor de edad y no cuenta con el consentimiento de su representante legal.',
      'La Compañía considera por cualquier otro motivo que el registro no es apropiado.',
    ],
  },
  {
    id: 'account',
    title: 'Artículo 4 (Gestión de la cuenta)',
    paragraphs: [
      'Los usuarios gestionarán la información de su cuenta bajo su propia responsabilidad.',
      'Los usuarios no permitirán que terceros utilicen su cuenta ni la prestarán, transferirán o cambiarán de titular.',
      'La Compañía no será responsable de los daños derivados de una gestión inadecuada de la cuenta o causas similares, salvo dolo o negligencia grave de la Compañía.',
    ],
  },
  {
    id: 'service',
    title: 'Artículo 5 (Contenido de la App)',
    paragraphs: [
      'La Compañía ofrece servicios de apoyo al aprendizaje de jazz, incluidos materiales didácticos, audio, apoyo a la interpretación, evaluación, seguimiento del progreso y funciones relacionadas.',
      'La Compañía podrá modificar, ampliar, suspender o interrumpir toda o parte de la App cuando sea necesario por mejoras, mantenimiento, cumplimiento legal u otros motivos.',
    ],
  },
  {
    id: 'fees',
    title: 'Artículo 6 (Tarifas)',
    paragraphs: [
      'Los planes de pago abiertos a nuevas suscripciones en la App son el Plan Biblioteca (mensual) y el Plan Biblioteca + Lecciones (mensual), ambos ofrecidos como suscripciones de renovación automática de la App Store. El Plan Biblioteca anual está cerrado a nuevas altas; solo los suscriptores anuales existentes pueden mantenerlo o cambiar al plan mensual.',
      'La tarifa de cada plan de pago es el importe mostrado al usuario en la App Store.',
      'El importe cobrado corresponde a lo mostrado en la App Store en el momento de la compra (impuestos incluidos cuando se indique).',
      'El precio mostrado puede variar según país o región, moneda, normativa fiscal, precios de Apple u otros factores.',
      'Una prueba gratuita de siete días (u oferta inicial equivalente) solo está disponible para primeras suscripciones elegibles al Plan Biblioteca + Lecciones. No son elegibles los usuarios que ya hayan utilizado un plan de pago o una prueba gratuita en el mismo grupo de suscripciones. La elegibilidad y las condiciones siguen la determinación de Apple y lo mostrado en la App Store en el momento de la compra.',
    ],
  },
  {
    id: 'iap',
    title: 'Artículo 7 (Facturación, renovación, cancelación y reembolsos)',
    paragraphs: [
      'La compra, facturación y pago de los planes de pago se realizan mediante Apple In-App Purchase.',
      'Si se ofrece prueba gratuita, el momento del primer cobro, la cancelación y demás condiciones siguen lo indicado en la App Store y los términos de Apple.',
      'Los planes de pago se renuevan automáticamente según el plan elegido en la App Store (los mensuales cada mes; los anuales existentes cada año) salvo que el usuario los cancele.',
      'La gestión, cancelación y métodos de cobro siguen la configuración de la cuenta de Apple o de suscripciones de la App Store.',
      'Eliminar la App por sí solo no cancela la suscripción.',
      'La procedencia y el trámite de reembolsos siguen las políticas y procedimientos de Apple; la Compañía podría no poder emitir reembolsos directamente.',
      'La Compañía concede, mantiene, suspende o gestiona los derechos de acceso según la confirmación de compra y demás información proporcionada por Apple.',
    ],
  },
  {
    id: 'prohibited',
    title: 'Artículo 8 (Conductas prohibidas)',
    paragraphs: ['Los usuarios no deberán realizar ninguna de las siguientes acciones al utilizar la App:'],
    points: [
      'Actos que infrinjan las leyes o el orden público y las buenas costumbres.',
      'Actos que vulneren los derechos de propiedad intelectual, reputación, crédito, privacidad u otros derechos o intereses de la Compañía o de terceros.',
      'Actos que interfieran o puedan interferir en el funcionamiento de la App.',
      'Acceso no autorizado, ingeniería inversa, análisis de código fuente, búsqueda de vulnerabilidades o generación de carga excesiva.',
      'Transferencia, préstamo, uso compartido o suplantación de cuentas.',
      'Copia, reproducción, redistribución o venta no autorizada de la App o del Contenido.',
      'Uso de la App con fines ilícitos.',
      'Cualquier otra conducta que la Compañía considere inapropiada.',
    ],
  },
  {
    id: 'streaming',
    title: 'Artículo 9 (Retransmisión y grabación)',
    paragraphs: [
      'La Compañía permite en principio que los usuarios utilicen la App mediante retransmisiones en directo, publicación de vídeos, grabaciones y medios similares (conjuntamente, «Streaming»). El Streaming que incluya contenido de planes de pago también está permitido dentro del alcance de este Artículo.',
      'Al realizar Streaming, los usuarios deberán cumplir cada una de las siguientes condiciones.',
      'Si resulta necesario para el funcionamiento de la App, la Compañía podrá restringir o prohibir determinados Streamings debido a cambios en estos Términos, cambios en el Contenido u otros motivos, notificándolo por medios razonables.',
      'Para consultas sobre Streaming, contacta con la dirección del Artículo 16.',
    ],
    points: [
      'Utilizar la propia cuenta del usuario (se prohíbe compartir, prestar o suplantar cuentas).',
      'No utilizar el Streaming para copiar, reproducir, redistribuir o vender sin autorización la App o el Contenido.',
      'No infringir los derechos de la Compañía ni de terceros.',
      'No realizar conductas prohibidas por estos Términos.',
    ],
  },
  {
    id: 'intellectual',
    title: 'Artículo 10 (Propiedad intelectual)',
    paragraphs: [
      'Los derechos de autor, marcas comerciales y demás derechos de propiedad intelectual sobre la App y el Contenido pertenecen a la Compañía o a sus titulares legítimos. Los usuarios no podrán utilizarlos salvo autorización expresa de la Compañía.',
    ],
  },
  {
    id: 'suspension',
    title: 'Artículo 11 (Suspensión del uso)',
    paragraphs: [
      'Si un usuario incumple estos Términos o si la Compañía lo considera necesario para el funcionamiento de la App, podrá restringir el uso, suspender o eliminar la cuenta sin previo aviso.',
    ],
  },
  {
    id: 'disclaimer',
    title: 'Artículo 12 (Exención y limitación de responsabilidad)',
    paragraphs: [
      'La Compañía no garantiza que la App cumpla un fin concreto del usuario ni que disponga de funciones, precisión, utilidad o continuidad determinadas.',
      'La Compañía no será responsable de los daños derivados del uso o imposibilidad de uso de la App, salvo dolo o negligencia grave de la Compañía.',
      'Incluso si la Compañía resultara responsable de daños, la responsabilidad por negligencia leve se limitará al equivalente de las tarifas abonadas por el usuario a la Compañía en el mes inmediatamente anterior al mes en que ocurrió el daño, salvo que la ley prohíba dicha limitación.',
    ],
  },
  {
    id: 'withdrawal',
    title: 'Artículo 13 (Eliminación de la cuenta)',
    paragraphs: [
      'Los usuarios pueden solicitar la eliminación de su cuenta según el procedimiento establecido por la Compañía.',
      'La eliminación de la cuenta y la cancelación de una suscripción de la App Store son trámites distintos.',
      'Si una suscripción sigue activa, la Compañía podría no poder completar la eliminación de la cuenta hasta que deje de estar activa. En ese caso, cancela primero la suscripción en Ajustes → Apple ID → Suscripciones (o en la configuración de suscripciones de la App Store) y luego solicita la eliminación de la cuenta.',
    ],
  },
  {
    id: 'changes',
    title: 'Artículo 14 (Cambios en los Términos)',
    paragraphs: [
      'La Compañía podrá modificar estos Términos cuando sea necesario. En caso de cambios importantes, lo notificará dentro de la App, en su sitio web o por otros medios adecuados.',
    ],
  },
  {
    id: 'jurisdiction',
    title: 'Artículo 15 (Legislación aplicable y jurisdicción)',
    paragraphs: [
      'Estos Términos se rigen por las leyes de Japón. Todas las controversias entre la Compañía y los usuarios relativas a la App se someterán a la jurisdicción exclusiva en primera instancia del Tribunal de Distrito de Tokio o del Tribunal Sumario de Tokio, según la cuantía.',
    ],
  },
  {
    id: 'contact',
    title: 'Artículo 16 (Contacto)',
    paragraphs: [
      'Para consultas sobre estos Términos, contacta con:',
      'KindWords LLC (Godo Kaisha KindWords)',
      'Correo electrónico: toshiotawa@me.com',
    ],
  },
];

const webHighlightsEs: string[] = [
  'Nota: si hay diferencias, prevalecen los originales en japonés o inglés.',
  'El Servicio es una plataforma web dedicada al aprendizaje del jazz.',
  'Planes: Biblioteca (¥2,980/mes o $12.99/mes) y Biblioteca + Lecciones (¥5,980/mes). La prueba gratuita de 7 días aplica solo a la primera suscripción a Biblioteca + Lecciones desde una cuenta Free. Las nuevas altas se limitan a Biblioteca + Lecciones en Japón y a Biblioteca fuera de Japón.',
  'Pago mediante Stripe o Lemon Squeezy con renovación automática. Puedes cancelar antes de la próxima renovación.',
  'El streaming y la publicación de vídeos están permitidos en principio (Artículo 9), incluso con contenido de pago.',
];

const iosHighlightsEs: string[] = [
  'Nota: si hay diferencias, prevalecen los originales en japonés o inglés.',
  'La App es una aplicación de iOS para aprender jazz.',
  'Planes: Biblioteca (mensual) y Biblioteca + Lecciones (mensual) al precio mostrado en la App Store.',
  'La facturación, cancelación y reembolsos se rigen por Apple In-App Purchase. Eliminar la App no cancela la suscripción.',
  'El streaming y la publicación de vídeos están permitidos en principio (Artículo 9), incluso con contenido de pago.',
];

const TERMS_COPY: Record<TermsVariant, Partial<Record<TermsLocale, TermsCopy>> & { ja: TermsCopy; en: TermsCopy }> = {
  web: {
    ja: {
      articles: webTermsJa,
      highlights: webHighlightsJa,
      lastUpdated: LAST_UPDATED,
      summaryHeading: '利用規約（要約）',
      detailLinkLabel: '詳細な利用規約を確認する',
    },
    en: {
      articles: webTermsEn,
      highlights: webHighlightsEn,
      lastUpdated: LAST_UPDATED_EN,
      summaryHeading: 'Terms of Service (Summary)',
      detailLinkLabel: 'Read the full Terms of Service',
    },
    de: {
      articles: webTermsDe,
      highlights: webHighlightsDe,
      lastUpdated: LAST_UPDATED_DE,
      summaryHeading: 'Nutzungsbedingungen (Kurzfassung)',
      detailLinkLabel: 'Vollständige Nutzungsbedingungen lesen',
    },
    ko: {
      articles: webTermsKo,
      highlights: webHighlightsKo,
      lastUpdated: LAST_UPDATED_KO,
      summaryHeading: '이용약관 (요약)',
      detailLinkLabel: '이용약관 전문 보기',
    },
    'zh-Hant': {
      articles: webTermsZhHant,
      highlights: webHighlightsZhHant,
      lastUpdated: LAST_UPDATED_ZH_HANT,
      summaryHeading: '服務條款（摘要）',
      detailLinkLabel: '閱讀完整服務條款',
    },
    it: {
      articles: webTermsIt,
      highlights: webHighlightsIt,
      lastUpdated: LAST_UPDATED_IT,
      summaryHeading: 'Termini di servizio (riepilogo)',
      detailLinkLabel: 'Leggi i Termini completi',
    },
    fr: {
      articles: webTermsFr,
      highlights: webHighlightsFr,
      lastUpdated: LAST_UPDATED_FR,
      summaryHeading: 'Conditions d’utilisation (résumé)',
      detailLinkLabel: 'Lire l’intégralité des Conditions',
    },
    es: {
      articles: webTermsEs,
      highlights: webHighlightsEs,
      lastUpdated: LAST_UPDATED_ES,
      summaryHeading: 'Términos de servicio (resumen)',
      detailLinkLabel: 'Leer los Términos completos',
    },
  },
  ios: {
    ja: {
      articles: iosTermsJa,
      highlights: iosHighlightsJa,
      lastUpdated: LAST_UPDATED,
      summaryHeading: '利用規約（要約）',
      detailLinkLabel: '詳細な利用規約を確認する',
    },
    en: {
      articles: iosTermsEn,
      highlights: iosHighlightsEn,
      lastUpdated: LAST_UPDATED_EN,
      summaryHeading: 'Terms of Service (Summary)',
      detailLinkLabel: 'Read the full Terms of Service',
    },
    de: {
      articles: iosTermsDe,
      highlights: iosHighlightsDe,
      lastUpdated: LAST_UPDATED_DE,
      summaryHeading: 'Nutzungsbedingungen (Kurzfassung)',
      detailLinkLabel: 'Vollständige Nutzungsbedingungen lesen',
    },
    ko: {
      articles: iosTermsKo,
      highlights: iosHighlightsKo,
      lastUpdated: LAST_UPDATED_KO,
      summaryHeading: '이용약관 (요약)',
      detailLinkLabel: '이용약관 전문 보기',
    },
    'zh-Hant': {
      articles: iosTermsZhHant,
      highlights: iosHighlightsZhHant,
      lastUpdated: LAST_UPDATED_ZH_HANT,
      summaryHeading: '服務條款（摘要）',
      detailLinkLabel: '閱讀完整服務條款',
    },
    it: {
      articles: iosTermsIt,
      highlights: iosHighlightsIt,
      lastUpdated: LAST_UPDATED_IT,
      summaryHeading: 'Termini di servizio (riepilogo)',
      detailLinkLabel: 'Leggi i Termini completi',
    },
    fr: {
      articles: iosTermsFr,
      highlights: iosHighlightsFr,
      lastUpdated: LAST_UPDATED_FR,
      summaryHeading: 'Conditions d’utilisation (résumé)',
      detailLinkLabel: 'Lire l’intégralité des Conditions',
    },
    es: {
      articles: iosTermsEs,
      highlights: iosHighlightsEs,
      lastUpdated: LAST_UPDATED_ES,
      summaryHeading: 'Términos de servicio (resumen)',
      detailLinkLabel: 'Leer los Términos completos',
    },
  },
};

export interface GetTermsContentOptions {
  variant: TermsVariant;
  locale: TermsLocale;
}

export const getTermsContent = ({ variant, locale }: GetTermsContentOptions): TermsCopy =>
  TERMS_COPY[variant][locale] ?? TERMS_COPY[variant].en;
