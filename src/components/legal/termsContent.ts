export interface TermsArticle {
  id: string;
  title: string;
  paragraphs: string[];
  points?: string[];
}

export type TermsLocale = 'ja' | 'en';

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
      '本サービスの新規受付対象の有料プランは「プレミアムプラン」および上位プランの「プレミアム＋コーチングプラン」とします。利用料金は、プレミアムプランが月額3,980円（税込）または$24.99/月、プレミアム＋コーチングプランが月額9,960円（税込）または$63.99/月（既存プレミアムプラン会員がコーチングを追加アップグレードする場合は月額5,980円（税込）または$39/月）とします。なお、年額プラン（34,800円（税込）または$199/年）は新規受付を終了しており、既存契約者のみ解約または月額プランへ変更するまで現行条件で継続されます。',
      '当社所定の条件に該当する利用者には、無料プラン（Free会員）からのプレミアム＋コーチングプラン初回同時申込時に限り、7日間の無料トライアル期間（以下「トライアル」といいます。）を付与することがあります。プレミアムプラン単体への新規申込、既存プレミアムプラン会員によるコーチング機能の追加申込、又は過去に無料トライアルを利用済みの場合はトライアルの対象外となり、その他所定の条件により対象外となる場合があります。',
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
      'Paid plans open for new signups are the Premium Plan (¥3,980/month tax included or $24.99/month) and the higher-tier Premium + Coaching Plan (¥9,960/month tax included or $63.99/month; existing Premium members can upgrade for +¥5,980/month tax included or +$39/month), depending on your account billing currency. Annual plans (¥34,800/year tax included or $199/year) are closed to new signups; existing annual subscribers continue under their current terms until cancelled or switched to monthly.',
      'Eligible users may be granted a seven-day free trial period (the “Trial”) only upon initial combined signup for the Premium + Coaching Plan from a Free account. Standalone Premium signups, coaching add-on upgrades from an existing Premium Plan, users who have previously used a free trial, and other ineligible users do not qualify for the Trial.',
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
  '有料プランはプレミアム（月額3,980円（税込））と上位プランのプレミアム＋コーチング（月額9,960円（税込）、既存プレミアム会員の追加アップグレード時は月額5,980円（税込））です。7日間無料トライアルはFree会員からのプレミアム＋コーチング初回同時申込時のみ対象となります（既存プレミアム会員の追加申込・過去の無料体験利用済みは対象外。年額プランは新規受付終了、既存契約者のみ継続・月額変更可）。',
  'お支払いはStripeまたはLemon Squeezy等を通じて行い、トライアル終了後は月額プランは1か月単位、年額プランは1年単位で自動更新されます。解約は次回更新前までに所定の手続きが必要です。',
  '実況配信・動画投稿は原則として許可されています（第9条）。有料コンテンツを含む配信も可能です。',
  '禁止事項、免責、個人情報の取扱いは本規約およびプライバシーポリシーに従います。',
];

const webHighlightsEn: string[] = [
  'The Service is a web-based platform for jazz learning support.',
  'Paid plans are Premium (¥3,980/month tax incl. or $24.99/month) and Premium + Coaching (¥9,960/month tax incl. or $63.99/month; +¥5,980/month or +$39/month when upgrading from Premium). The 7-day free trial applies only to eligible first-time combined Premium + Coaching signups from a Free account (not available for upgrades from Premium or if previously used). Annual plans are closed to new signups; existing annual subscribers remain active until cancelled or switched to monthly.',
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

const TERMS_COPY: Record<TermsVariant, Record<TermsLocale, TermsCopy>> = {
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
  },
};

export interface GetTermsContentOptions {
  variant: TermsVariant;
  locale: TermsLocale;
}

export const getTermsContent = ({ variant, locale }: GetTermsContentOptions): TermsCopy =>
  TERMS_COPY[variant][locale];
