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
      '「プレミアムプラン」とは、本サービスにおいて当社が有料で提供する基本有料プランをいい、「プレミアム＋コーチングプラン」とは、プレミアムプランの機能に加え個別コーチング機能を提供する上位プランをいいます。',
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
      '本サービスの新規受付対象の有料プランは「プレミアムプラン」および上位プランの「プレミアム＋コーチングプラン」とします。利用料金は、プレミアムプランが月額3,980円（税込）または$24.99/月、プレミアム＋コーチングプランが月額9,960円（税込）または$59.99/月とします（既存のStripe月額プレミアム会員から上位プランへ即時アップグレードする場合は残期間分の差額を日割り請求します）。なお、年額プラン（34,800円（税込）または$199/年）は新規受付を終了しており、既存契約者のみ解約または月額プランへ変更するまで現行条件で継続されます。',
      '当社所定の条件に該当する利用者には、無料プラン（Free会員）からのプレミアム＋コーチングプラン初回申込時に限り、7日間の無料トライアル期間（以下「トライアル」といいます。）を付与することがあります。プレミアムプラン単体への新規申込、既存プレミアムプラン会員からのアップグレード、又は過去に無料トライアルを利用済みの場合はトライアルの対象外となり、その他所定の条件により対象外となる場合があります。',
      '利用料金は、申込画面、決済画面又は当社が別途表示する方法により明示します。',
      '当社は、必要に応じて利用料金を変更することがあります。この場合、変更後の料金の適用時期及び内容を事前に合理的な方法で周知します。',
    ],
  },
  {
    id: 'payment',
    title: '第7条（支払方法、更新、解約）',
    paragraphs: [
      '有料プラン（プレミアムプランおよびプレミアム＋コーチングプラン。以下同じ。）の支払は、Stripe、Lemon Squeezyその他当社指定の決済事業者を通じて行うものとします。',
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
      'なお、有料プラン（プレミアムプランおよびプレミアム＋コーチングプラン）の解約とアカウント退会は別途手続が必要となる場合があります。',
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
      '“Premium Plan” means the base paid plan offered by the Company through the Service, and “Premium + Coaching Plan” means the higher-tier paid plan combining Premium features with personal coaching.',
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
      'Paid plans open for new signups are the Premium Plan (¥3,980/month tax included or $24.99/month) and the higher-tier Premium + Coaching Plan (¥9,960/month tax included or $59.99/month), depending on your account billing currency (existing monthly Stripe Premium members can upgrade immediately with the prorated difference billed at the time of upgrade). Annual plans (¥34,800/year tax included or $199/year) are closed to new signups; existing annual subscribers continue under their current terms until cancelled or switched to monthly.',
      'Eligible users may be granted a seven-day free trial period (the “Trial”) only upon initial signup for the Premium + Coaching Plan from a Free account. Standalone Premium signups, upgrades from an existing Premium Plan, users who have previously used a free trial, and other ineligible users do not qualify for the Trial.',
      'Fees are displayed on the application screen, checkout screen, or by other means specified by the Company.',
      'The Company may change fees when necessary. In such cases, the Company shall notify users in advance by reasonable means of the effective date and content of the change.',
    ],
  },
  {
    id: 'payment',
    title: 'Article 7 (Payment, Renewal, and Cancellation)',
    paragraphs: [
      'Payment for paid plans (the Premium Plan and the Premium + Coaching Plan; hereinafter the same) shall be made through Stripe, Lemon Squeezy, or other payment processors designated by the Company.',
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
      'Cancellation of a paid plan (the Premium Plan or the Premium + Coaching Plan) and account withdrawal may require separate procedures.',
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
      '「プレミアムプラン」とは、本アプリ内で提供される基本の有料自動更新サブスクリプションをいい、「プレミアム＋コーチングプラン」とは、プレミアムプランの機能に加え個別コーチング機能を提供する上位の有料自動更新サブスクリプションをいいます。',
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
      '本アプリで新規受付対象の有料プランは、「プレミアムプラン（月額）」および上位プランである「プレミアム＋コーチングプラン（月額）」の2種類です（いずれもApp Storeの自動更新サブスクリプション）。なお、年額プレミアムプランは新規受付を終了しており、既存の年額契約者のみ解約または月額プランへの変更まで継続できます。',
      '各有料プランの利用料金は、App Store上で利用者に表示される金額とします。',
      '日本のApp Storeを含め、実際に適用される金額は、利用時点のApp Store上の表示に従います（税込表示がある場合はその表示）。',
      '国又は地域、通貨、税制、Appleによる価格設定上の処理その他の事情により、利用者に表示される価格が異なる場合があります。',
      '7日間の無料トライアル（又はこれに相当する無料お試し期間）は、「プレミアム＋コーチングプラン」を初回お申し込みの場合に限り対象となります。同一サブスクリプショングループで過去に有料プラン又は無料体験を利用済みの場合は対象外となり、実際の資格判定および内容はAppleの判定ならびに利用時点のApp Store上の表示に従います。',
    ],
  },
  {
    id: 'iap',
    title: '第7条（課金、更新、解約、返金）',
    paragraphs: [
      '有料プラン（プレミアムプランおよびプレミアム＋コーチングプラン。以下同じ。）の購入、請求及び決済は、AppleのIn-App Purchase（アプリ内課金）を通じて行われます。',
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
      '“Premium Plan” means the base paid auto-renewing subscription offered within the App, and “Premium + Coaching Plan” means the higher-tier paid auto-renewing subscription combining Premium features with personal coaching.',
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
      'Paid plans open for new signups in the App are the Premium Plan (monthly) and the higher-tier Premium + Coaching Plan (monthly), both offered as auto-renewing App Store subscriptions. The annual Premium Plan is closed to new signups; only existing annual subscribers may continue it or switch to a monthly plan.',
      'The fee for each paid plan is the amount displayed to the user on the App Store.',
      'The amount charged follows the App Store display at the time of purchase (including tax where shown).',
      'The price displayed may differ depending on country or region, currency, tax rules, Apple’s pricing, or other factors.',
      'A seven-day free trial (or equivalent introductory offer) is available only for eligible first-time signups to the Premium + Coaching Plan. Users who have previously used a paid plan or free trial in the same subscription group are not eligible. Eligibility and offer terms follow Apple’s determination and the App Store display at the time of purchase.',
    ],
  },
  {
    id: 'iap',
    title: 'Article 7 (Billing, Renewal, Cancellation, and Refunds)',
    paragraphs: [
      'Purchase, billing, and payment for paid plans (the Premium Plan and the Premium + Coaching Plan; hereinafter the same) are made through Apple In-App Purchase.',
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
  '有料プランはプレミアム（月額3,980円（税込））と上位プランのプレミアム＋コーチング（月額9,960円（税込））です。7日間無料トライアルはFree会員からのプレミアム＋コーチング初回申込時のみ対象となります（既存プレミアム会員からのアップグレード・過去の無料体験利用済みは対象外。年額プランは新規受付終了、既存契約者のみ継続・月額変更可）。',
  'お支払いはStripeまたはLemon Squeezy等を通じて行い、トライアル終了後は月額プランは1か月単位、年額プランは1年単位で自動更新されます。解約は次回更新前までに所定の手続きが必要です。',
  '実況配信・動画投稿は原則として許可されています（第9条）。有料コンテンツを含む配信も可能です。',
  '禁止事項、免責、個人情報の取扱いは本規約およびプライバシーポリシーに従います。',
];

const webHighlightsEn: string[] = [
  'The Service is a web-based platform for jazz learning support.',
  'Paid plans are Premium (¥3,980/month tax incl. or $24.99/month) and Premium + Coaching (¥9,960/month tax incl. or $59.99/month). The 7-day free trial applies only to eligible first-time Premium + Coaching signups from a Free account (not available for upgrades from Premium or if previously used). Annual plans are closed to new signups; existing annual subscribers remain active until cancelled or switched to monthly.',
  'Payment is processed through Stripe, Lemon Squeezy, or other designated processors; after any trial, monthly plans renew every month and annual plans renew every year. Cancel before the next renewal as instructed.',
  'Live streaming and video uploads are generally permitted (Article 9), including paid plan content.',
  'Prohibited conduct, disclaimers, and personal data handling are governed by these Terms and the Privacy Policy.',
];

const iosHighlightsJa: string[] = [
  '本アプリはジャズ学習支援を目的としたiOSアプリです。',
  '有料プランはプレミアム（月額）と上位プランのプレミアム＋コーチング（月額）の2種類で、価格は利用時点のApp Storeの表示に従います（年額プレミアムは新規受付終了、既存契約者のみ継続・月額変更可）。7日間無料トライアルはプレミアム＋コーチングの初回申込時のみ対象となります（同一サブスクリプショングループでの利用履歴等により対象外となる場合あり）。',
  '課金・解約・返金はAppleのIn-App PurchaseおよびApp Storeの設定に従います。アプリを削除しただけではサブスクリプションは解約されません。',
  '実況配信・動画投稿は原則として許可されています（第9条）。有料コンテンツを含む配信も可能です。',
  '個人情報はiOS版プライバシーポリシーに従います。',
];

const iosHighlightsEn: string[] = [
  'The App is an iOS application for jazz learning support.',
  'Paid plans are Premium (monthly) and the higher-tier Premium + Coaching (monthly); pricing follows the App Store display at the time of purchase (the annual Premium plan is closed to new signups; existing annual subscribers may continue or switch to monthly). A seven-day free trial applies only to eligible first-time Premium + Coaching signups (subject to Apple’s eligibility rules for the subscription group).',
  'Billing, cancellation, and refunds follow Apple In-App Purchase and App Store settings. Deleting the App does not cancel the subscription.',
  'Live streaming and video uploads are generally permitted (Article 9), including paid plan content.',
  'Personal information is handled under the iOS Privacy Policy.',
];

const LAST_UPDATED = '2026年7月5日';
const LAST_UPDATED_EN = 'July 5, 2026';

const LAST_UPDATED_DE = '5. Juli 2026';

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
      '„Premium-Plan“ bezeichnet den kostenpflichtigen Basisplan des Unternehmens; „Premium + Coaching-Plan“ bezeichnet den höherwertigen Plan, der Premium-Funktionen mit persönlichem Coaching kombiniert.',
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
      'Für Neuanmeldungen stehen der Premium-Plan (¥3,980/Monat inkl. Steuer oder $24.99/Monat) und der höherwertige Premium + Coaching-Plan (¥9,960/Monat inkl. Steuer oder $59.99/Monat) je nach Kontowährung zur Verfügung (bestehende monatliche Stripe Premium-Mitglieder können sofort gegen anteilige Berechnung upgraden). Jahrespläne (¥34,800/Jahr oder $199/Jahr) sind für Neuanmeldungen geschlossen; bestehende Jahresabonnenten laufen zu ihren aktuellen Bedingungen weiter.',
      'Berechtigte Nutzer können ausschließlich bei der erstmaligen Anmeldung für den Premium + Coaching-Plan von einem Free-Konto eine 7-tägige kostenlose Testphase („Testphase“) erhalten. Einzelne Premium-Anmeldungen, Upgrades von einem bestehenden Premium-Plan sowie Nutzer mit bereits genutzter Testphase sind nicht berechtigt.',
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
      '„Premium-Plan“ bezeichnet das kostenpflichtige Basis-Abo in der App; „Premium + Coaching-Plan“ bezeichnet das höherwertige Abo mit persönlichem Coaching.',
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
      'Für Neuanmeldungen in der App stehen der Premium-Plan (monatlich) und der höherwertige Premium + Coaching-Plan (monatlich) als automatisch verlängernde App Store-Abos zur Verfügung. Der jährliche Premium-Plan ist für Neuanmeldungen geschlossen.',
      'Der jeweils gültige Preis richtet sich nach der Anzeige im App Store zum Kaufzeitpunkt (ggf. inkl. Steuer) und kann je nach Land, Währung und Apple-Preisgestaltung variieren.',
      'Eine 7-tägige kostenlose Testphase gilt ausschließlich für berechtigte Erst-Anmeldungen für Premium + Coaching. Die Berechtigung richtet sich nach den Regeln von Apple für die Abo-Gruppe.',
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
  'Kostenpflichtige Pläne sind Premium (¥3,980/Monat oder $24.99/Monat) und Premium + Coaching (¥9,960/Monat oder $59.99/Monat). Die 7-tägige Testphase gilt nur für berechtigte Erst-Anmeldungen für Premium + Coaching von einem Free-Konto.',
  'Die Abrechnung erfolgt über Stripe oder Lemon Squeezy mit automatischer Verlängerung. Kündigung ist jederzeit vor dem nächsten Verlängerungsdatum möglich.',
  'Streaming und Video-Uploads sind grundsätzlich erlaubt (Artikel 9).',
];

const iosHighlightsDe: string[] = [
  'Hinweis: Im Zweifel sind die japanische bzw. englische Originalfassung rechtlich maßgeblich.',
  'Die App ist eine iOS-Anwendung zum Jazz-Lernen.',
  'Kostenpflichtige Pläne sind Premium (monatlich) und Premium + Coaching (monatlich) gemäß der Anzeige im App Store.',
  'Abrechnung, Kündigung und Erstattungen erfolgen über Apple In-App Purchase. Das Löschen der App kündigt das Abo nicht.',
  'Streaming und Video-Uploads sind grundsätzlich erlaubt (Artikel 9).',
];

const LAST_UPDATED_FR = '5 juillet 2026';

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
      '« Plan Premium » désigne l’offre payante de base ; « Plan Premium + Coaching » désigne l’offre supérieure incluant un coaching personnalisé.',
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
      'Les offres ouvertes aux nouvelles inscriptions sont le Plan Premium (¥3,980/mois ou $24.99/mois) et le Plan Premium + Coaching (¥9,960/mois ou $59.99/mois), selon la devise du compte (mise à niveau immédiate au prorata pour les abonnés mensuels Stripe Premium). Les plans annuels sont fermés aux nouvelles inscriptions.',
      'Un essai gratuit de 7 jours peut être accordé uniquement lors d’une première souscription à Premium + Coaching depuis un compte Free.',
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
    paragraphs: ['« Utilisateur », « Membre », « Plan Premium », « Plan Premium + Coaching » et « Contenu » désignent respectivement toute personne utilisant l’app, tout compte inscrit, les deux abonnements mensuels auto-renouvelables et l’ensemble des ressources fournies.'],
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
      'Les abonnements ouverts sont Premium (mensuel) et Premium + Coaching (mensuel), au tarif affiché dans l’App Store lors de l’achat. L’essai gratuit de 7 jours s’applique uniquement à la première souscription éligible à Premium + Coaching selon les règles d’Apple.',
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
  'Offres : Premium (¥3,980/mois ou $24.99/mois) et Premium + Coaching (¥9,960/mois ou $59.99/mois). L’essai de 7 jours concerne uniquement la première souscription à Premium + Coaching depuis Free.',
  'Paiement via Stripe ou Lemon Squeezy avec renouvellement automatique. Résiliation possible avant la prochaine échéance.',
  'Streaming et vidéos en principe autorisés (Article 9).',
];

const iosHighlightsFr: string[] = [
  'Note : en cas de divergence, les versions originales japonaise ou anglaise font juridiquement foi.',
  'L’app est une application iOS pour apprendre le jazz.',
  'Offres : Premium (mensuel) et Premium + Coaching (mensuel) au prix affiché dans l’App Store.',
  'Facturation, résiliation et remboursements via Apple In-App Purchase. Supprimer l’app ne résilie pas l’abonnement.',
  'Streaming et vidéos en principe autorisés (Article 9).',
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
    fr: {
      articles: webTermsFr,
      highlights: webHighlightsFr,
      lastUpdated: LAST_UPDATED_FR,
      summaryHeading: 'Conditions d’utilisation (résumé)',
      detailLinkLabel: 'Lire l’intégralité des Conditions',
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
    fr: {
      articles: iosTermsFr,
      highlights: iosHighlightsFr,
      lastUpdated: LAST_UPDATED_FR,
      summaryHeading: 'Conditions d’utilisation (résumé)',
      detailLinkLabel: 'Lire l’intégralité des Conditions',
    },
  },
};

export interface GetTermsContentOptions {
  variant: TermsVariant;
  locale: TermsLocale;
}

export const getTermsContent = ({ variant, locale }: GetTermsContentOptions): TermsCopy =>
  TERMS_COPY[variant][locale] ?? TERMS_COPY[variant].en;
