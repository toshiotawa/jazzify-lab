import type { TermsLocale } from '@/components/legal/termsContent';

export type PrivacyVariant = 'web' | 'ios';

export interface PrivacySectionData {
  title: string;
  paragraphs: string[];
  bullets?: string[];
  /** Rendered after bullets when order matters (e.g. delegation notice). */
  trailingParagraphs?: string[];
}

export interface PrivacyPageCopy {
  pageTitle: string;
  lastUpdated: string;
  companyFooter: string;
  dataProtectionLine: string;
  sections: PrivacySectionData[];
}

const LAST_UPDATED_JA = '2026年4月3日';
const LAST_UPDATED_EN = 'April 3, 2026';

const webPrivacyJa: PrivacyPageCopy = {
  pageTitle: 'プライバシーポリシー',
  lastUpdated: LAST_UPDATED_JA,
  companyFooter: '合同会社KindWords',
  dataProtectionLine: '個人情報保護責任者: 永吉俊雄',
  sections: [
    {
      title: '1. 事業者情報',
      paragraphs: [
        '事業者名：合同会社KindWords',
        '所在地：〒174-0072 東京都板橋区南常盤台1-11-6 レフア南常盤台101',
        '代表者：永吉俊雄',
        'お問い合わせ先：toshiotawa@me.com',
      ],
    },
    {
      title: '2. 取得する情報',
      paragraphs: ['当社は、本サービスの提供にあたり、以下の情報を取得することがあります。'],
      bullets: [
        '会員登録、プロフィール設定その他の入力フォームに利用者が入力する情報（例：ニックネーム、メールアドレス、居住国その他利用者が任意に入力する情報）',
        '本サービスの利用に伴って生成または記録される情報（例：利用日時、学習進捗、演奏ログ、アクセス履歴、端末情報、IPアドレス、エラー情報）',
        'お問い合わせ、アンケート、サポート対応等を通じて利用者が任意に提供する情報',
        '決済に関連して外部決済事業者から当社に提供される情報（例：購入状況、注文情報、トークン化された決済ID、サブスクリプション状態等）',
        'なお、当社はクレジットカード番号等の決済情報そのものを取得・保有しません。',
      ],
    },
    {
      title: '3. 取得方法',
      paragraphs: ['当社は、次の方法により情報を取得します。'],
      bullets: [
        '利用者による入力',
        '本サービスの利用に伴う自動取得',
        '利用者からの問い合わせや連絡',
        '外部事業者からの連携',
      ],
    },
    {
      title: '4. 利用目的',
      paragraphs: ['当社は、取得した情報を以下の目的で利用します。'],
      bullets: [
        '本サービスの提供、維持、運営のため',
        '本人確認、アカウント管理、ログイン認証のため',
        '利用料金の決済、請求、返金対応、購入状況確認のため',
        'サポート対応、お問い合わせ対応のため',
        '不正利用の防止、利用規約違反への対応、セキュリティ確保のため',
        'サービス改善、新機能開発、品質向上のため',
        '重要なお知らせ、メンテナンス情報、規約・ポリシー変更等の通知のため',
        '個人を特定できない形式に加工した統計情報の作成および利用のため',
      ],
    },
    {
      title: '5. 外部事業者の利用',
      paragraphs: [
        '当社は、本サービスの運営にあたり、以下の外部事業者を利用することがあります。',
      ],
      bullets: [
        'Stripe / Lemon Squeezy：決済、購入管理、サブスクリプション管理',
        'Supabase：データベース、認証、バックエンド機能',
        'Netlify：ホスティング、配信基盤',
      ],
      trailingParagraphs: [
        '当社は、利用目的の達成に必要な範囲で、これらの外部事業者に情報の取扱いを委託することがあります。この場合、当社は委託先に対し、適切な契約締結その他必要かつ適切な監督を行います。',
      ],
    },
    {
      title: '6. 第三者提供',
      paragraphs: [
        '当社は、法令に基づく場合を除き、利用者の個人情報を、あらかじめ本人の同意を得ることなく第三者に提供しません。',
        'ただし、利用目的の達成に必要な範囲で外部事業者に取扱いを委託する場合は、この限りではありません。',
      ],
    },
    {
      title: '7. 国外事業者の利用',
      paragraphs: [
        '当社は、クラウドサービス、決済サービスその他外部事業者の利用に伴い、利用者情報を外国に所在する事業者またはその関連事業者が取り扱う場合があります。',
        '当社は、当該取扱いに関し、適用法令に従い必要な対応を行います。',
      ],
    },
    {
      title: '8. Cookie等の利用',
      paragraphs: [
        '当社は、本サービスの提供、ログイン状態の維持、セキュリティ確保その他サービス運営に必要な範囲で、Cookieその他これに類する技術を利用することがあります。',
        '当社は、Web版の利用状況把握およびマーケティング効果の測定のため、Google LLCが提供するGoogle Analytics 4（GA4）を利用しています。GA4は、Cookieまたはこれに類する識別子を用いて、ページ閲覧数、登録導線の利用状況等の統計情報を収集します。収集された情報はGoogleのプライバシーポリシーに従って管理されます。Googleのプライバシーポリシーは https://policies.google.com/privacy をご参照ください。',
        '当社は、広告配信および広告効果測定のため、Meta Platforms, Inc.が提供するMeta PixelおよびConversions APIを利用する場合があります。これらは、Cookieまたはこれに類する識別子、ならびにハッシュ化したメールアドレス等を用いて、登録完了、無料トライアル開始、有料購読開始等のコンバージョンを測定し、広告配信の最適化に利用することがあります。収集された情報はMetaのプライバシーポリシーに従って管理されます。Metaのプライバシーポリシーは https://www.facebook.com/privacy/policy/ をご参照ください。Meta Pixel / Conversions API は設定が有効な場合にのみ動作します。',
      ],
    },
    {
      title: '9. 安全管理措置',
      paragraphs: [
        '当社は、個人情報の漏えい、滅失または毀損の防止その他個人情報の安全管理のため、必要かつ適切な措置を講じます。',
      ],
    },
    {
      title: '10. 開示、訂正、削除、利用停止等',
      paragraphs: [
        '利用者は、当社に対し、法令の定めに従い、自己の個人情報について開示、訂正、追加、削除、利用停止その他の請求を行うことができます。',
        '請求を希望する場合は、下記お問い合わせ先までご連絡ください。当社は、本人確認の上、法令に従って適切に対応します。',
      ],
    },
    {
      title: '11. 未成年者の利用',
      paragraphs: [
        '未成年者が本サービスを利用する場合は、必要に応じて保護者の同意を得た上で利用してください。',
      ],
    },
    {
      title: '12. 本ポリシーの変更',
      paragraphs: [
        '当社は、必要に応じて本ポリシーを変更することがあります。重要な変更がある場合は、本サービス上で周知その他適切な方法により通知します。',
      ],
    },
    {
      title: '13. お問い合わせ窓口',
      paragraphs: [
        '合同会社KindWords',
        'プライバシーに関するお問い合わせ先：toshiotawa@me.com',
      ],
    },
  ],
};

const webPrivacyEn: PrivacyPageCopy = {
  pageTitle: 'Privacy Policy',
  lastUpdated: LAST_UPDATED_EN,
  companyFooter: 'KindWords LLC (Godo Kaisha KindWords)',
  dataProtectionLine: 'Personal information protection manager: Toshio Nagayoshi',
  sections: [
    {
      title: '1. Business operator information',
      paragraphs: [
        'Name: KindWords LLC (Godo Kaisha KindWords)',
        'Address: 1-11-6 Minami-Tokiwadai, Itabashi-ku, Tokyo 174-0072, Japan (Lehua Minami-Tokiwadai 101)',
        'Representative: Toshio Nagayoshi',
        'Contact: toshiotawa@me.com',
      ],
    },
    {
      title: '2. Information we collect',
      paragraphs: ['We may collect the following information in providing the Service.'],
      bullets: [
        'Information entered in registration, profile settings, and other forms (e.g., nickname, email address, country of residence, and other optional information)',
        'Information generated or recorded through use of the Service (e.g., usage times, learning progress, play logs, access history, device information, IP address, error information)',
        'Information voluntarily provided through inquiries, surveys, or support',
        'Information provided to us by external payment processors in connection with payments (e.g., purchase status, order information, tokenized payment IDs, subscription status)',
        'We do not obtain or retain full payment card numbers.',
      ],
    },
    {
      title: '3. How we collect information',
      paragraphs: ['We collect information by the following means.'],
      bullets: [
        'Information you provide',
        'Automatic collection when you use the Service',
        'Inquiries and communications from you',
        'Integration from external service providers',
      ],
    },
    {
      title: '4. Purposes of use',
      paragraphs: ['We use collected information for the following purposes.'],
      bullets: [
        'To provide, maintain, and operate the Service',
        'For identity verification, account management, and login authentication',
        'For billing, invoicing, refunds, and confirming purchase status',
        'For support and responding to inquiries',
        'To prevent fraud, respond to Terms violations, and ensure security',
        'To improve the Service, develop new features, and enhance quality',
        'For important notices, maintenance information, and changes to terms and policies',
        'To create and use statistical information in a form that does not identify individuals',
      ],
    },
    {
      title: '5. External service providers',
      paragraphs: [
        'We may use the following external providers in operating the Service.',
      ],
      bullets: [
        'Stripe / Lemon Squeezy: payments, purchase management, subscription management',
        'Supabase: database, authentication, backend',
        'Netlify: hosting and delivery infrastructure',
      ],
      trailingParagraphs: [
        'We may entrust handling of information to these providers to the extent necessary to achieve the purposes of use. In such cases, we enter appropriate agreements with processors and exercise necessary and appropriate supervision.',
      ],
    },
    {
      title: '6. Third-party disclosure',
      paragraphs: [
        'Except as required by law, we do not provide personal information to third parties without prior consent.',
        'However, this does not apply to entrustment to external processors to the extent necessary to achieve the purposes of use.',
      ],
    },
    {
      title: '7. Use of providers outside Japan',
      paragraphs: [
        'In connection with cloud services, payment services, and other external providers, your information may be handled by businesses or their affiliates located outside Japan.',
        'We take necessary measures in accordance with applicable laws regarding such handling.',
      ],
    },
    {
      title: '8. Cookies and similar technologies',
      paragraphs: [
        'We may use cookies and similar technologies to the extent necessary to provide the Service, maintain login sessions, ensure security, and operate the Service.',
        'We use Google Analytics 4 (GA4) provided by Google LLC to understand Web usage and measure marketing performance. GA4 may use cookies or similar identifiers to collect statistical information such as page views and signup funnel activity. Information collected is handled under Google’s privacy policy: https://policies.google.com/privacy',
        'We may use Meta Pixel and the Meta Conversions API provided by Meta Platforms, Inc. for advertising delivery and conversion measurement. These technologies may use cookies or similar identifiers, and hashed email addresses, to measure events such as signup completion, free-trial starts, and paid subscriptions, and to optimize ad delivery. Information collected is handled under Meta’s privacy policy: https://www.facebook.com/privacy/policy/ Meta Pixel / Conversions API run only when configured.',
      ],
    },
    {
      title: '9. Security measures',
      paragraphs: [
        'We implement necessary and appropriate measures to prevent leakage, loss, or damage of personal information and to manage it securely.',
      ],
    },
    {
      title: '10. Disclosure, correction, deletion, and suspension of use',
      paragraphs: [
        'You may request access, correction, addition, deletion, suspension of use, or other requests regarding your personal information in accordance with law.',
        'Please contact us at the address below. We will respond appropriately after verifying your identity in accordance with law.',
      ],
    },
    {
      title: '11. Minors',
      paragraphs: [
        'If a minor uses the Service, please obtain parental consent as necessary.',
      ],
    },
    {
      title: '12. Changes to this Policy',
      paragraphs: [
        'We may change this Policy when necessary. If there are important changes, we will notify users through the Service or by other appropriate means.',
      ],
    },
    {
      title: '13. Contact',
      paragraphs: [
        'KindWords LLC (Godo Kaisha KindWords)',
        'Privacy inquiries: toshiotawa@me.com',
      ],
    },
  ],
};

const iosPrivacyJa: PrivacyPageCopy = {
  pageTitle: 'プライバシーポリシー（iOSアプリ版）',
  lastUpdated: LAST_UPDATED_JA,
  companyFooter: '合同会社KindWords',
  dataProtectionLine: '個人情報保護責任者: 永吉俊雄',
  sections: [
    {
      title: '1. 事業者情報',
      paragraphs: [
        '事業者名：合同会社KindWords',
        '所在地：〒174-0072 東京都板橋区南常盤台1-11-6 レフア南常盤台101',
        '代表者：永吉俊雄',
        'お問い合わせ先：toshiotawa@me.com',
      ],
    },
    {
      title: '2. 取得する情報',
      paragraphs: ['当社は、本アプリの提供にあたり、以下の情報を取得することがあります。'],
      bullets: [
        'アカウント登録、プロフィール設定その他の入力フォームに利用者が入力する情報（例：ニックネーム、メールアドレス、居住国その他利用者が任意に入力する情報）',
        '本アプリの利用に伴って生成または記録される情報（例：利用日時、学習進捗、演奏ログ、端末情報、IPアドレス、エラー情報）',
        'お問い合わせ等を通じて利用者が任意に提供する情報',
        'アプリ内課金に関連してAppleまたは関連サービスを通じて当社が確認する情報（例：購入状況、商品識別子、取引確認情報、サブスクリプション状態等）',
        'なお、当社はクレジットカード番号等の決済情報そのものを取得・保有しません。',
      ],
    },
    {
      title: '3. 取得方法',
      paragraphs: ['当社は、次の方法により情報を取得します。'],
      bullets: [
        '利用者による入力',
        '本アプリの利用に伴う自動取得',
        '利用者からの問い合わせや連絡',
        'Appleのアプリ内課金に関する連携',
      ],
    },
    {
      title: '4. 利用目的',
      paragraphs: ['当社は、取得した情報を以下の目的で利用します。'],
      bullets: [
        '本アプリの提供、維持、運営のため',
        '本人確認、アカウント管理、ログイン認証のため',
        'アプリ内課金の購入確認、利用権限の付与、請求・返金関連対応のため',
        'サポート対応、お問い合わせ対応のため',
        '不正利用の防止、利用規約違反への対応、セキュリティ確保のため',
        'サービス改善、新機能開発、品質向上のため',
        '重要なお知らせ、メンテナンス情報、規約・ポリシー変更等の通知のため',
        '個人を特定できない形式に加工した統計情報の作成および利用のため',
      ],
    },
    {
      title: '5. 外部事業者の利用',
      paragraphs: [
        '当社は、本アプリの運営にあたり、以下の外部事業者を利用することがあります。',
      ],
      bullets: [
        'Apple：アプリ配信、アプリ内課金',
        'Supabase：データベース、認証、バックエンド機能',
        'Netlifyその他当社が利用する配信・運用基盤：関連ウェブページ、サポートページ等の提供',
      ],
      trailingParagraphs: [
        '当社は、利用目的の達成に必要な範囲で、これらの外部事業者に情報の取扱いを委託することがあります。この場合、当社は必要かつ適切な監督を行います。',
      ],
    },
    {
      title: '6. 第三者提供',
      paragraphs: [
        '当社は、法令に基づく場合を除き、利用者の個人情報を、あらかじめ本人の同意を得ることなく第三者に提供しません。',
        'ただし、利用目的の達成に必要な範囲で外部事業者に取扱いを委託する場合は、この限りではありません。',
      ],
    },
    {
      title: '7. 国外事業者の利用',
      paragraphs: [
        '当社は、クラウドサービスその他外部事業者の利用に伴い、利用者情報を外国に所在する事業者またはその関連事業者が取り扱う場合があります。',
        '当社は、当該取扱いに関し、適用法令に従い必要な対応を行います。',
      ],
    },
    {
      title: '8. アナリティクス・広告関連',
      paragraphs: [
        '現時点で、本アプリには第三者の広告SDKまたは第三者提供を伴うアクセス解析SDKを導入していません。',
        '今後これらを導入する場合は、本ポリシーおよびApp Store Connect上の申告内容を更新します。',
        'なお、本アプリでは、どの Apple Ads キャンペーンやキーワードからインストールに至ったかを計測するため、Apple の AdServices（Apple Ads アトリビューション）を利用しています。取得したアトリビューション結果は、アプリのアナリティクス用識別子およびログイン後のアカウントに紐付けて保存し、広告効果測定および分析のために利用します。この計測では ATT（App Tracking Transparency）プロンプトの表示、IDFA の取得、および他社アプリ・ウェブサイトを横断したトラッキングは行いません。',
      ],
    },
    {
      title: '9. 安全管理措置',
      paragraphs: [
        '当社は、個人情報の漏えい、滅失または毀損の防止その他個人情報の安全管理のため、必要かつ適切な措置を講じます。',
      ],
    },
    {
      title: '10. 開示、訂正、削除、利用停止等',
      paragraphs: [
        '利用者は、当社に対し、法令の定めに従い、自己の個人情報について開示、訂正、追加、削除、利用停止その他の請求を行うことができます。',
        '請求を希望する場合は、下記お問い合わせ先までご連絡ください。当社は、本人確認の上、法令に従って適切に対応します。',
      ],
    },
    {
      title: '11. 未成年者の利用',
      paragraphs: [
        '未成年者が本アプリを利用する場合は、必要に応じて保護者の同意を得た上で利用してください。',
      ],
    },
    {
      title: '12. 本ポリシーの変更',
      paragraphs: [
        '当社は、必要に応じて本ポリシーを変更することがあります。重要な変更がある場合は、本アプリ内、当社ウェブサイトその他適切な方法により通知します。',
      ],
    },
    {
      title: '13. お問い合わせ窓口',
      paragraphs: [
        '合同会社KindWords',
        'プライバシーに関するお問い合わせ先：toshiotawa@me.com',
      ],
    },
  ],
};

const iosPrivacyEn: PrivacyPageCopy = {
  pageTitle: 'Privacy Policy (iOS App)',
  lastUpdated: LAST_UPDATED_EN,
  companyFooter: 'KindWords LLC (Godo Kaisha KindWords)',
  dataProtectionLine: 'Personal information protection manager: Toshio Nagayoshi',
  sections: [
    {
      title: '1. Business operator information',
      paragraphs: [
        'Name: KindWords LLC (Godo Kaisha KindWords)',
        'Address: 1-11-6 Minami-Tokiwadai, Itabashi-ku, Tokyo 174-0072, Japan (Lehua Minami-Tokiwadai 101)',
        'Representative: Toshio Nagayoshi',
        'Contact: toshiotawa@me.com',
      ],
    },
    {
      title: '2. Information we collect',
      paragraphs: ['We may collect the following information in providing the App.'],
      bullets: [
        'Information entered in account registration, profile settings, and other forms (e.g., nickname, email address, country of residence, and other optional information)',
        'Information generated or recorded through use of the App (e.g., usage times, learning progress, play logs, device information, IP address, error information)',
        'Information voluntarily provided through inquiries',
        'Information we confirm through Apple or related services in connection with in-app purchases (e.g., purchase status, product identifiers, transaction confirmation, subscription status)',
        'We do not obtain or retain full payment card numbers.',
      ],
    },
    {
      title: '3. How we collect information',
      paragraphs: ['We collect information by the following means.'],
      bullets: [
        'Information you provide',
        'Automatic collection when you use the App',
        'Inquiries and communications from you',
        'Integration related to Apple In-App Purchase',
      ],
    },
    {
      title: '4. Purposes of use',
      paragraphs: ['We use collected information for the following purposes.'],
      bullets: [
        'To provide, maintain, and operate the App',
        'For identity verification, account management, and login authentication',
        'To confirm in-app purchases, grant entitlements, and handle billing and refunds',
        'For support and responding to inquiries',
        'To prevent fraud, respond to Terms violations, and ensure security',
        'To improve the App, develop new features, and enhance quality',
        'For important notices, maintenance information, and changes to terms and policies',
        'To create and use statistical information in a form that does not identify individuals',
      ],
    },
    {
      title: '5. External service providers',
      paragraphs: [
        'We may use the following external providers in operating the App.',
      ],
      bullets: [
        'Apple: app distribution and in-app purchases',
        'Supabase: database, authentication, backend',
        'Netlify and other delivery/operations infrastructure we use: related web pages, support pages, etc.',
      ],
      trailingParagraphs: [
        'We may entrust handling of information to these providers to the extent necessary to achieve the purposes of use. In such cases, we exercise necessary and appropriate supervision.',
      ],
    },
    {
      title: '6. Third-party disclosure',
      paragraphs: [
        'Except as required by law, we do not provide personal information to third parties without prior consent.',
        'However, this does not apply to entrustment to external processors to the extent necessary to achieve the purposes of use.',
      ],
    },
    {
      title: '7. Use of providers outside Japan',
      paragraphs: [
        'In connection with cloud services and other external providers, your information may be handled by businesses or their affiliates located outside Japan.',
        'We take necessary measures in accordance with applicable laws regarding such handling.',
      ],
    },
    {
      title: '8. Analytics and advertising',
      paragraphs: [
        'We do not currently integrate third-party advertising SDKs or analytics SDKs that involve disclosure to third parties.',
        'If we introduce such technologies in the future, we will update this Policy and the disclosures on App Store Connect.',
        'The App uses Apple’s AdServices (Apple Ads attribution) to measure which Apple Ads campaign or keyword led to an install. The resulting attribution data is stored linked to the App’s analytics ID and, after login, your account, and is used for advertising effectiveness measurement and analytics, without an ATT prompt, IDFA, or cross-app tracking.',
      ],
    },
    {
      title: '9. Security measures',
      paragraphs: [
        'We implement necessary and appropriate measures to prevent leakage, loss, or damage of personal information and to manage it securely.',
      ],
    },
    {
      title: '10. Disclosure, correction, deletion, and suspension of use',
      paragraphs: [
        'You may request access, correction, addition, deletion, suspension of use, or other requests regarding your personal information in accordance with law.',
        'Please contact us at the address below. We will respond appropriately after verifying your identity in accordance with law.',
      ],
    },
    {
      title: '11. Minors',
      paragraphs: [
        'If a minor uses the App, please obtain parental consent as necessary.',
      ],
    },
    {
      title: '12. Changes to this Policy',
      paragraphs: [
        'We may change this Policy when necessary. If there are important changes, we will notify users within the App, on our website, or by other appropriate means.',
      ],
    },
    {
      title: '13. Contact',
      paragraphs: [
        'KindWords LLC (Godo Kaisha KindWords)',
        'Privacy inquiries: toshiotawa@me.com',
      ],
    },
  ],
};

const LAST_UPDATED_DE = '3. April 2026';

const webPrivacyDe: PrivacyPageCopy = {
  pageTitle: 'Datenschutzerklärung',
  lastUpdated: LAST_UPDATED_DE,
  companyFooter: 'KindWords LLC (Godo Kaisha KindWords)',
  dataProtectionLine: 'Verantwortlicher für Datenschutz: Toshio Nagayoshi',
  sections: [
    {
      title: 'Hinweis zur maßgeblichen Fassung',
      paragraphs: [
        'Hinweis: Diese deutsche Fassung dient der besseren Verständlichkeit. Im Zweifel oder bei Abweichungen sind die japanische bzw. englische Originalfassung rechtlich maßgeblich.',
      ],
    },
    {
      title: '1. Anbieterinformationen',
      paragraphs: [
        'Name: KindWords LLC (Godo Kaisha KindWords)',
        'Anschrift: 1-11-6 Minami-Tokiwadai, Itabashi-ku, Tokyo 174-0072, Japan (Lehua Minami-Tokiwadai 101)',
        'Vertretungsberechtigter: Toshio Nagayoshi',
        'Kontakt: toshiotawa@me.com',
      ],
    },
    {
      title: '2. Erhobene Informationen',
      paragraphs: ['Im Rahmen der Bereitstellung des Dienstes können wir folgende Daten erheben:'],
      bullets: [
        'Angaben in Registrierungs-, Profil- und sonstigen Formularen (z. B. Spitzname, E-Mail-Adresse, Wohnsitzland)',
        'Bei der Nutzung erzeugte oder gespeicherte Daten (z. B. Nutzungszeiten, Lernfortschritt, Spielprotokolle, Zugriffsverlauf, Gerätedaten, IP-Adresse, Fehlerberichte)',
        'Freiwillig über Anfragen, Umfragen oder Support bereitgestellte Angaben',
        'Von externen Zahlungsdienstleistern übermittelte Zahlungsdaten (z. B. Kaufstatus, Bestelldaten, tokenisierte Zahlungs-IDs, Abostatus)',
        'Vollständige Kreditkartennummern werden von uns weder erhoben noch gespeichert.',
      ],
    },
    {
      title: '3. Art der Datenerhebung',
      paragraphs: ['Wir erheben Daten durch:'],
      bullets: [
        'Ihre direkten Eingaben',
        'Automatische Erfassung bei Nutzung des Dienstes',
        'Ihre Anfragen und Kommunikation',
        'Anbindungen externer Dienstleister',
      ],
    },
    {
      title: '4. Zwecke der Verarbeitung',
      paragraphs: ['Wir nutzen die erhobenen Daten für folgende Zwecke:'],
      bullets: [
        'Bereitstellung, Wartung und Betrieb des Dienstes',
        'Identitätsprüfung, Kontoverwaltung und Authentifizierung',
        'Abrechnung, Rechnungsstellung, Erstattungen und Kaufprüfung',
        'Support und Beantwortung von Anfragen',
        'Betrugsprävention, Durchsetzung der Nutzungsbedingungen und Sicherheit',
        'Verbesserung des Dienstes, Entwicklung neuer Funktionen und Qualitätssicherung',
        'Wichtige Hinweise, Wartungsankündigungen sowie Änderungen von Bedingungen und Richtlinien',
        'Erstellung und Nutzung anonymisierter Statistiken',
      ],
    },
    {
      title: '5. Externe Dienstleister',
      paragraphs: ['Für den Betrieb des Dienstes nutzen wir ggf. folgende externe Anbieter:'],
      bullets: [
        'Stripe / Lemon Squeezy: Zahlungen, Kauf- und Aboverwaltung',
        'Supabase: Datenbank, Authentifizierung und Backend',
        'Netlify: Hosting und Auslieferungsinfrastruktur',
      ],
      trailingParagraphs: [
        'Soweit erforderlich, beauftragen wir diese Dienstleister unter Abschluss geeigneter Vereinbarungen und üben angemessene Kontrolle aus.',
      ],
    },
    {
      title: '6. Weitergabe an Dritte',
      paragraphs: [
        'Sofern nicht gesetzlich vorgeschrieben, geben wir personenbezogene Daten ohne vorherige Einwilligung nicht an Dritte weiter.',
        'Ausgenommen ist die Auftragsverarbeitung durch externe Dienstleister im Rahmen der genannten Zwecke.',
      ],
    },
    {
      title: '7. Anbieter außerhalb Japans',
      paragraphs: [
        'Im Zusammenhang mit Cloud-, Zahlungs- und anderen Diensten können Ihre Daten durch Anbieter außerhalb Japans verarbeitet werden. Wir ergreifen die nach geltendem Recht erforderlichen Maßnahmen.',
      ],
    },
    {
      title: '8. Cookies und ähnliche Technologien',
      paragraphs: [
        'Wir verwenden Cookies und ähnliche Technologien für Sitzungsverwaltung, Sicherheit und Betrieb des Dienstes.',
        'Zur Analyse der Web-Nutzung und Messung von Marketingmaßnahmen nutzen wir Google Analytics 4 (GA4) der Google LLC. Informationen dazu finden Sie in der Datenschutzerklärung von Google: https://policies.google.com/privacy',
        'Für Anzeigenauslieferung und Conversion-Messung können wir Meta Pixel und die Meta Conversions API (Meta Platforms, Inc.) einsetzen. Diese sind nur aktiv, wenn sie entsprechend konfiguriert sind. Details: https://www.facebook.com/privacy/policy/',
      ],
    },
    {
      title: '9. Sicherheitsmaßnahmen',
      paragraphs: [
        'Wir treffen notwendige und angemessene Maßnahmen, um Verlust, unbefugte Weitergabe oder Beschädigung personenbezogener Daten zu verhindern.',
      ],
    },
    {
      title: '10. Auskunft, Berichtigung, Löschung und Einschränkung',
      paragraphs: [
        'Sie können im Rahmen der gesetzlichen Bestimmungen Auskunft, Berichtigung, Ergänzung, Löschung oder Einschränkung der Verarbeitung Ihrer Daten verlangen. Bitte wenden Sie sich an die unten genannte Kontaktadresse.',
      ],
    },
    {
      title: '11. Minderjährige',
      paragraphs: [
        'Minderjährige nutzen den Dienst bitte gegebenenfalls nur mit Einwilligung der Erziehungsberechtigten.',
      ],
    },
    {
      title: '12. Änderungen dieser Richtlinie',
      paragraphs: [
        'Wir können diese Datenschutzerklärung bei Bedarf aktualisieren. Über wesentliche Änderungen informieren wir im Dienst oder auf andere geeignete Weise.',
      ],
    },
    {
      title: '13. Kontakt',
      paragraphs: [
        'KindWords LLC (Godo Kaisha KindWords)',
        'Datenschutzanfragen: toshiotawa@me.com',
      ],
    },
  ],
};

const iosPrivacyDe: PrivacyPageCopy = {
  pageTitle: 'Datenschutzerklärung (iOS-App)',
  lastUpdated: LAST_UPDATED_DE,
  companyFooter: 'KindWords LLC (Godo Kaisha KindWords)',
  dataProtectionLine: 'Verantwortlicher für Datenschutz: Toshio Nagayoshi',
  sections: [
    {
      title: 'Hinweis zur maßgeblichen Fassung',
      paragraphs: [
        'Hinweis: Diese deutsche Fassung dient der besseren Verständlichkeit. Im Zweifel oder bei Abweichungen sind die japanische bzw. englische Originalfassung rechtlich maßgeblich.',
      ],
    },
    {
      title: '1. Anbieterinformationen',
      paragraphs: [
        'Name: KindWords LLC (Godo Kaisha KindWords)',
        'Anschrift: 1-11-6 Minami-Tokiwadai, Itabashi-ku, Tokyo 174-0072, Japan (Lehua Minami-Tokiwadai 101)',
        'Vertretungsberechtigter: Toshio Nagayoshi',
        'Kontakt: toshiotawa@me.com',
      ],
    },
    {
      title: '2. Erhobene Informationen',
      paragraphs: ['Im Rahmen der Bereitstellung der App können wir folgende Daten erheben:'],
      bullets: [
        'Angaben in Registrierungs- und Profilformularen (z. B. Spitzname, E-Mail-Adresse, Wohnsitzland)',
        'Bei Nutzung der App erzeugte Daten (z. B. Nutzungszeiten, Lernfortschritt, Spielprotokolle, Gerätedaten, IP-Adresse, Fehlerberichte)',
        'Freiwillige Angaben im Rahmen von Anfragen',
        'Über Apple bestätigte Kaufdaten für In-App-Käufe (z. B. Kaufstatus, Produkt-IDs, Transaktionsbestätigung, Abostatus)',
        'Vollständige Kreditkartennummern werden von uns weder erhoben noch gespeichert.',
      ],
    },
    {
      title: '3. Art der Datenerhebung',
      paragraphs: ['Daten werden über direkte Eingaben, automatische Erfassung, Anfragen sowie die Anbindung an Apple In-App Purchase erhoben.'],
    },
    {
      title: '4. Zwecke der Verarbeitung',
      paragraphs: ['Wir nutzen die Daten für Betrieb, Authentifizierung, Kaufprüfung, Support, Sicherheit, Produktverbesserung, wichtige Mitteilungen sowie anonymisierte Statistiken.'],
    },
    {
      title: '5. Externe Dienstleister',
      paragraphs: ['Für den Betrieb der App nutzen wir ggf. folgende Anbieter:'],
      bullets: [
        'Apple: App-Auslieferung und In-App-Käufe',
        'Supabase: Datenbank, Authentifizierung und Backend',
        'Netlify und weitere Infrastruktur: zugehörige Web- und Supportseiten',
      ],
    },
    {
      title: '6. Weitergabe an Dritte',
      paragraphs: [
        'Sofern nicht gesetzlich vorgeschrieben, geben wir personenbezogene Daten ohne vorherige Einwilligung nicht an Dritte weiter (ausgenommen Auftragsverarbeitung).',
      ],
    },
    {
      title: '7. Anbieter außerhalb Japans',
      paragraphs: [
        'Daten können durch Cloud- oder andere externe Anbieter außerhalb Japans verarbeitet werden; wir ergreifen die gesetzlich erforderlichen Maßnahmen.',
      ],
    },
    {
      title: '8. Analyse- und Werbe-SDKs',
      paragraphs: [
        'Derzeit binden wir keine Werbe-SDKs oder Analyse-SDKs von Drittanbietern mit Weitergabe an Dritte ein. Bei künftiger Einführung aktualisieren wir diese Richtlinie und die App Store Connect-Angaben.',
        'Die App nutzt zudem Apple AdServices (Apple Ads Attribution), um zu messen, welche Apple-Ads-Kampagne oder welches Keyword zu einer Installation geführt hat. Das Ergebnis wird verknüpft mit der Analyse-ID der App und nach dem Login mit Ihrem Konto gespeichert und zur Messung der Werbewirksamkeit sowie zur Analyse verwendet – ohne ATT-Abfrage, ohne IDFA und ohne App-übergreifendes Tracking.',
      ],
    },
    {
      title: '9. Sicherheitsmaßnahmen',
      paragraphs: ['Wir ergreifen notwendige und angemessene technische sowie organisatorische Sicherheitsmaßnahmen.'],
    },
    {
      title: '10. Auskunft, Berichtigung, Löschung und Einschränkung',
      paragraphs: ['Bitte kontaktieren Sie uns per E-Mail an toshiotawa@me.com, um Ihre gesetzlichen Rechte geltend zu machen.'],
    },
    {
      title: '11. Minderjährige',
      paragraphs: ['Minderjährige nutzen die App bitte gegebenenfalls nur mit Einwilligung der Erziehungsberechtigten.'],
    },
    {
      title: '12. Änderungen dieser Richtlinie',
      paragraphs: ['Wesentliche Änderungen geben wir in der App, auf der Website oder auf andere geeignete Weise bekannt.'],
    },
    {
      title: '13. Kontakt',
      paragraphs: [
        'KindWords LLC (Godo Kaisha KindWords)',
        'Datenschutzanfragen: toshiotawa@me.com',
      ],
    },
  ],
};

const LAST_UPDATED_FR = '3 avril 2026';

const webPrivacyFr: PrivacyPageCopy = {
  pageTitle: 'Politique de confidentialité',
  lastUpdated: LAST_UPDATED_FR,
  companyFooter: 'KindWords LLC (Godo Kaisha KindWords)',
  dataProtectionLine: 'Responsable de la protection des données : Toshio Nagayoshi',
  sections: [
    {
      title: 'Note relative à la version faisant foi',
      paragraphs: [
        'Note : cette version française est fournie à titre indicatif. En cas de divergence ou de doute, les versions originales japonaise ou anglaise font juridiquement foi.',
      ],
    },
    {
      title: '1. Informations sur l’éditeur',
      paragraphs: [
        'Nom : KindWords LLC (Godo Kaisha KindWords)',
        'Adresse : 1-11-6 Minami-Tokiwadai, Itabashi-ku, Tokyo 174-0072, Japon (Lehua Minami-Tokiwadai 101)',
        'Représentant : Toshio Nagayoshi',
        'Contact : toshiotawa@me.com',
      ],
    },
    {
      title: '2. Données collectées',
      paragraphs: ['Nous pouvons collecter :'],
      bullets: [
        'Les informations saisies dans les formulaires (pseudonyme, e-mail, pays de résidence)',
        'Les données générées par l’usage du Service (horaires, progression, journaux de jeu, appareil, IP, erreurs)',
        'Les informations transmises volontairement lors de demandes de support ou questionnaires',
        'Les informations de paiement fournies par Stripe / Lemon Squeezy (statut d’achat, ID tokenisé, statut d’abonnement). Nous ne conservons pas les numéros complets de carte bancaire.',
      ],
    },
    {
      title: '3. Méthodes de collecte',
      paragraphs: ['Saisie directe, collecte automatique lors de l’utilisation, échanges de support et intégrations externes.'],
    },
    {
      title: '4. Finalités',
      paragraphs: ['Fourniture et maintenance du Service, authentification, facturation, support, sécurité, amélioration produit, notifications importantes et statistiques anonymisées.'],
    },
    {
      title: '5. Prestataires externes',
      paragraphs: ['Nous pouvons recourir à Stripe / Lemon Squeezy (paiement), Supabase (base de données / authentification) et Netlify (hébergement).'],
    },
    {
      title: '6. Partage avec des tiers',
      paragraphs: ['Sauf obligation légale ou sous-traitance encadrée, nous ne partageons pas vos données sans consentement préalable.'],
    },
    {
      title: '7. Prestataires hors du Japon',
      paragraphs: ['Certaines données peuvent être traitées par des prestataires cloud ou paiement situés hors du Japon, dans le respect des lois applicables.'],
    },
    {
      title: '8. Cookies et technologies similaires',
      paragraphs: [
        'Nous utilisons des cookies pour la session, la sécurité et l’analyse d’audience via Google Analytics 4 (https://policies.google.com/privacy).',
        'Lorsque configurés, Meta Pixel et Meta Conversions API peuvent être utilisés pour la mesure des conversions (https://www.facebook.com/privacy/policy/).',
      ],
    },
    {
      title: '9. Sécurité',
      paragraphs: ['Nous appliquons des mesures techniques et organisationnelles appropriées pour protéger vos données.'],
    },
    {
      title: '10. Vos droits',
      paragraphs: ['Vous pouvez demander l’accès, la rectification, la suppression ou la limitation de vos données via toshiotawa@me.com.'],
    },
    {
      title: '11. Mineurs',
      paragraphs: ['Les mineurs doivent utiliser le Service avec l’accord de leurs représentants légaux si nécessaire.'],
    },
    {
      title: '12. Modifications',
      paragraphs: ['Nous informerons les utilisateurs de toute modification importante de cette politique.'],
    },
    {
      title: '13. Contact',
      paragraphs: ['KindWords LLC (Godo Kaisha KindWords)', 'Confidentialité : toshiotawa@me.com'],
    },
  ],
};

const LAST_UPDATED_ZH_HANT_PRIVACY = '2026年4月3日';

const webPrivacyZhHant: PrivacyPageCopy = {
  pageTitle: '隱私權政策',
  lastUpdated: LAST_UPDATED_ZH_HANT_PRIVACY,
  companyFooter: 'KindWords LLC (Godo Kaisha KindWords)',
  dataProtectionLine: '個人資料保護負責人：Toshio Nagayoshi',
  sections: [
    {
      title: '正式版本說明',
      paragraphs: [
        '備註：此繁體中文版本僅供理解之用。若解釋上有差異或文字不清楚，以日文或英文原文為法律效力準據。',
      ],
    },
    {
      title: '1. 營運者資訊',
      paragraphs: [
        '名稱：KindWords LLC (Godo Kaisha KindWords)',
        '地址：1-11-6 Minami-Tokiwadai, Itabashi-ku, Tokyo 174-0072, Japan (Lehua Minami-Tokiwadai 101)',
        '代表人：Toshio Nagayoshi',
        '聯絡方式：toshiotawa@me.com',
      ],
    },
    {
      title: '2. 我們收集的資訊',
      paragraphs: ['我們在提供本服務時，可能會收集以下資訊。'],
      bullets: [
        '於註冊、個人資料設定及其他表單中輸入的資訊（例如：暱稱、電子郵件地址、居住國家及其他選填資訊）',
        '使用本服務時產生或記錄的資訊（例如：使用時間、學習進度、遊玩紀錄、存取紀錄、裝置資訊、IP 位址、錯誤資訊）',
        '透過詢問、問卷或客服支援主動提供的資訊',
        '外部金流服務商在付款過程中提供給我們的資訊（例如：購買狀態、訂單資訊、權杖化付款 ID、訂閱狀態）',
        '我們不會取得或保存完整的信用卡卡號。',
      ],
    },
    {
      title: '3. 收集方式',
      paragraphs: ['我們透過以下方式收集資訊。'],
      bullets: [
        '由你主動提供的資訊',
        '你使用本服務時的自動收集',
        '你與我們的聯繫與詢問內容',
        '來自外部服務供應商的系統整合',
      ],
    },
    {
      title: '4. 使用目的',
      paragraphs: ['我們將收集的資訊用於以下目的。'],
      bullets: [
        '提供、維護及營運本服務',
        '身分驗證、帳號管理與登入認證',
        '計費、開立帳單、退款及確認購買狀態',
        '提供客服支援與回覆詢問',
        '防範詐欺、處理違反條款行為及維護資訊安全',
        '改善本服務、開發新功能及提升品質',
        '發送重要通知、維護資訊及條款與政策變更通知',
        '製作並使用無法識別特定個人的統計資料',
      ],
    },
    {
      title: '5. 外部服務供應商',
      paragraphs: ['我們在營運本服務時，可能會使用以下外部供應商。'],
      bullets: [
        'Stripe / Lemon Squeezy：付款處理、購買管理、訂閱管理',
        'Supabase：資料庫、身分驗證、後端基礎設施',
        'Netlify：網站託管與內容發佈基礎設施',
      ],
      trailingParagraphs: [
        '在達成使用目的所需的範圍內，我們可能會委託上述供應商處理資料。此時，我們將與受託業者簽訂適當合約，並進行必要且妥善的監督。',
      ],
    },
    {
      title: '6. 向第三方提供',
      paragraphs: [
        '除法令規定外，未經事前同意，我們不會將個人資料提供給第三方。',
        '惟於達成使用目的所需範圍內委託外部業者處理之情形，不在此限。',
      ],
    },
    {
      title: '7. 使用日本境外之服務供應商',
      paragraphs: [
        '因使用雲端服務、金流服務及其他外部供應商，你的資訊可能由位於日本境外的業者或其關係企業處理。',
        '對於此類跨境處理，我們將依相關適用法令採取必要措施。',
      ],
    },
    {
      title: '8. Cookie 與類似技術',
      paragraphs: [
        '我們可能在提供本服務、維持登入工作階段、確保安全及營運本服務所需的範圍內，使用 Cookie 及類似技術。',
        '我們使用由 Google LLC 提供的 Google Analytics 4 (GA4)，以了解網站使用情況並衡量行銷成效。GA4 可能透過 Cookie 或類似識別碼收集瀏覽量與註冊流程等統計資訊。所收集資訊將依 Google 隱私權政策處理：https://policies.google.com/privacy',
        '我們可能使用 Meta Platforms, Inc. 提供的 Meta Pixel 與 Meta Conversions API，進行廣告投放與轉換成效衡量。相關技術可能使用 Cookie、類似識別碼及雜湊處理後的電子郵件地址，以衡量註冊完成、免費試用開始與付費訂閱等事件，並最佳化廣告投放。所收集資訊將依 Meta 隱私權政策處理：https://www.facebook.com/privacy/policy/。Meta Pixel / Conversions API 僅於啟用設定時運作。',
      ],
    },
    {
      title: '9. 安全管理措施',
      paragraphs: [
        '我們採取必要且適當的安全管理措施，以防止個人資料洩漏、遺失或毀損，並妥善保護你的資料。',
      ],
    },
    {
      title: '10. 查閱、更正、刪除與停止使用',
      paragraphs: [
        '你得依適用法令就你的個人資料請求查閱、更正、補充、刪除、停止使用或其他權利。',
        '請透過下方聯絡方式與我們聯繫；我們將於依法確認你的身分後妥善處理。',
      ],
    },
    {
      title: '11. 未成年人',
      paragraphs: [
        '未成年人使用本服務時，請視需要取得法定代理人（父母或監護人）同意。',
      ],
    },
    {
      title: '12. 本政策之變更',
      paragraphs: [
        '我們可能視需要修訂本政策。若有重大變更，將透過本服務內公告或其他適當方式通知使用者。',
      ],
    },
    {
      title: '13. 聯絡方式',
      paragraphs: [
        'KindWords LLC (Godo Kaisha KindWords)',
        '隱私權相關詢問：toshiotawa@me.com',
      ],
    },
  ],
};

const iosPrivacyZhHant: PrivacyPageCopy = {
  pageTitle: '隱私權政策（iOS App）',
  lastUpdated: LAST_UPDATED_ZH_HANT_PRIVACY,
  companyFooter: 'KindWords LLC (Godo Kaisha KindWords)',
  dataProtectionLine: '個人資料保護負責人：Toshio Nagayoshi',
  sections: [
    {
      title: '正式版本說明',
      paragraphs: [
        '備註：此繁體中文版本僅供理解之用。若解釋上有差異或文字不清楚，以日文或英文原文為法律效力準據。',
      ],
    },
    {
      title: '1. 營運者資訊',
      paragraphs: [
        '名稱：KindWords LLC (Godo Kaisha KindWords)',
        '地址：1-11-6 Minami-Tokiwadai, Itabashi-ku, Tokyo 174-0072, Japan (Lehua Minami-Tokiwadai 101)',
        '代表人：Toshio Nagayoshi',
        '聯絡方式：toshiotawa@me.com',
      ],
    },
    {
      title: '2. 我們收集的資訊',
      paragraphs: ['我們在提供本應用程式（以下稱「本 App」）時，可能會收集以下資訊。'],
      bullets: [
        '於帳號註冊、個人資料設定及其他表單中輸入的資訊（例如：暱稱、電子郵件地址、居住國家及其他選填資訊）',
        '使用本 App 時產生或記錄的資訊（例如：使用時間、學習進度、遊玩紀錄、裝置資訊、IP 位址、錯誤資訊）',
        '透過詢問主動提供的資訊',
        '就 App 內購買透過 Apple 或相關服務確認的資訊（例如：購買狀態、產品識別碼、交易驗證、訂閱狀態）',
        '我們不會取得或保存完整的信用卡卡號。',
      ],
    },
    {
      title: '3. 收集方式',
      paragraphs: ['我們透過以下方式收集資訊。'],
      bullets: [
        '由你主動提供的資訊',
        '你使用本 App 時的自動收集',
        '你與我們的聯繫與詢問內容',
        '與 Apple App 內購買相關之系統整合',
      ],
    },
    {
      title: '4. 使用目的',
      paragraphs: ['我們將收集的資訊用於以下目的。'],
      bullets: [
        '提供、維護及營運本 App',
        '身分驗證、帳號管理與登入認證',
        '確認 App 內購買、授予使用權限，以及處理計費與退款相關事宜',
        '提供客服支援與回覆詢問',
        '防範詐欺、處理違反條款行為及維護資訊安全',
        '改善本 App、開發新功能及提升品質',
        '發送重要通知、維護資訊及條款與政策變更通知',
        '製作並使用無法識別特定個人的統計資料',
      ],
    },
    {
      title: '5. 外部服務供應商',
      paragraphs: ['我們在營運本 App 時，可能會使用以下外部供應商。'],
      bullets: [
        'Apple：應用程式發佈與 App 內購買',
        'Supabase：資料庫、身分驗證、後端基礎設施',
        'Netlify 及我們使用的其他發佈／營運基礎設施：相關網頁、支援頁面等',
      ],
      trailingParagraphs: [
        '在達成使用目的所需的範圍內，我們可能會委託上述供應商處理資料，並進行必要且妥善的監督。',
      ],
    },
    {
      title: '6. 向第三方提供',
      paragraphs: [
        '除法令規定外，未經事前同意，我們不會將個人資料提供給第三方。',
        '惟於達成使用目的所需範圍內委託外部業者處理之情形，不在此限。',
      ],
    },
    {
      title: '7. 使用日本境外之服務供應商',
      paragraphs: [
        '因使用雲端服務及其他外部供應商，你的資訊可能由位於日本境外的業者或其關係企業處理。',
        '對於此類跨境處理，我們將依相關適用法令採取必要措施。',
      ],
    },
    {
      title: '8. 分析與廣告',
      paragraphs: [
        '本 App 目前未整合涉及向第三方揭露資料的第三方廣告 SDK 或分析 SDK。',
        '若未來導入此類技術，我們將更新本政策及 App Store Connect 上的揭露資訊。',
        '此外，本 App 使用 Apple 的 AdServices（Apple Ads 歸因）來衡量是哪一個 Apple Ads 廣告活動或關鍵字帶來安裝，並將結果與本 App 的分析識別碼及登入後的帳號關聯儲存，用於廣告成效衡量與分析；此機制不會顯示 ATT 提示、不會取得 IDFA，也不會進行跨 App 追蹤。',
      ],
    },
    {
      title: '9. 安全管理措施',
      paragraphs: [
        '我們採取必要且適當的安全管理措施，以防止個人資料洩漏、遺失或毀損，並妥善保護你的資料。',
      ],
    },
    {
      title: '10. 查閱、更正、刪除與停止使用',
      paragraphs: [
        '你得依適用法令就你的個人資料請求查閱、更正、補充、刪除、停止使用或其他權利。',
        '請透過下方聯絡方式與我們聯繫；我們將於依法確認你的身分後妥善處理。',
      ],
    },
    {
      title: '11. 未成年人',
      paragraphs: [
        '未成年人使用本 App 時，請視需要取得法定代理人（父母或監護人）同意。',
      ],
    },
    {
      title: '12. 本政策之變更',
      paragraphs: [
        '我們可能視需要修訂本政策。若有重大變更，將於本 App 內、官方網站或透過其他適當方式通知使用者。',
      ],
    },
    {
      title: '13. 聯絡方式',
      paragraphs: [
        'KindWords LLC (Godo Kaisha KindWords)',
        '隱私權相關詢問：toshiotawa@me.com',
      ],
    },
  ],
};

const LAST_UPDATED_KO_PRIVACY = '2026년 7월 5일';

const webPrivacyKo: PrivacyPageCopy = {
  pageTitle: '개인 정보 보호 정책',
  lastUpdated: LAST_UPDATED_KO_PRIVACY,
  companyFooter: 'KindWords LLC (Godo Kaisha KindWords)',
  dataProtectionLine: '개인정보 보호 관리자: 나가요시 토시오',
  sections: [
    {
      title: '원본 버전에 대한 안내',
      paragraphs: [
        '참고: 이 한국어 버전은 이해를 돕기 위한 안내입니다. 해석상 차이가 있거나 문구가 불명확한 경우 일본어 또는 영어 원본이 법적으로 우선합니다.',
      ],
    },
    {
      title: '1. 사업자정보',
      paragraphs: [
        'Name: KindWords LLC (Godo Kaisha KindWords)',
        '주소: 1-11-6 Minami-Tokiwadai, Itabashi-ku, Tokyo 174-0072, Japan (Lehua Minami-Tokiwadai 101)',
        '대표자 : 나가요시 토시오',
        'Contact: toshiotawa@me.com',
      ],
    },
    {
      title: '2. 당사가 수집하는 정보',
      paragraphs: ['당사는 서비스 제공 과정에서 다음과 같은 정보를 수집할 수 있습니다.'],
      bullets: [
        '등록, 프로필 설정 및 기타 양식에 입력된 정보(예: 닉네임, 이메일 주소, 거주 국가 및 기타 선택 정보)',
        '서비스 이용을 통해 생성되거나 기록되는 정보(예: 이용시간, 학습진행상황, 플레이로그, 접속기록, 기기정보, IP 주소, 오류정보 등)',
        '문의, 설문조사, 지원 등을 통해 자발적으로 제공되는 정보',
        '결제와 관련하여 외부 결제 처리업체가 당사에 제공한 정보(예: 구매 상태, 주문 정보, 토큰화된 결제 ID, 구독 상태)',
        '우리는 전체 지불 카드 번호를 얻거나 보유하지 않습니다.',
      ],
    },
    {
      title: '3. 정보 수집 방법',
      paragraphs: ['당사는 다음과 같은 방법으로 정보를 수집합니다.'],
      bullets: [
        '귀하가 제공하는 정보',
        '서비스 이용 시 자동 수집',
        '귀하의 문의 및 연락',
        '외부 서비스 제공업체와의 통합',
      ],
    },
    {
      title: '4. 이용 목적',
      paragraphs: ['당사는 수집한 정보를 다음의 목적을 위해 이용합니다.'],
      bullets: [
        '서비스를 제공, 유지, 운영하기 위해',
        '본인확인, 계정관리, 로그인 인증을 위해',
        '청구, 송장발행, 환불, 구매상태 확인을 위해',
        '문의사항에 대한 지원 및 답변을 위해',
        '사기방지, 약관위반 대응 및 보안 확보를 위해',
        '서비스 개선, 새로운 기능 개발 및 품질 향상을 위해',
        '중요한 공지사항, 유지보수 정보, 약관 및 정책 변경 사항에 대해',
        '개인을 식별할 수 없는 형태로 통계정보를 작성·이용하는 경우',
      ],
    },
    {
      title: '5. 외부 서비스 제공자',
      paragraphs: [
        '당사는 서비스를 운영하기 위해 다음과 같은 외부 공급자를 이용할 수 있습니다.',
      ],
      bullets: [
        'Stripe / Lemon Squeezy : 결제, 구매관리, 구독관리',
        'Supabase: 데이터베이스, 인증, 백엔드',
        'Netlify: 호스팅 및 전송 인프라',
      ],
      trailingParagraphs: [
        '당사는 사용 목적을 달성하는 데 필요한 범위 내에서 이러한 제공자에게 정보 처리를 위탁할 수 있습니다. 이러한 경우 당사는 처리자와 적절한 계약을 체결하고 필요하고 적절한 감독을 행사합니다.',
      ],
    },
    {
      title: '6. 제3자 공개',
      paragraphs: [
        '당사는 법률에 규정된 경우를 제외하고 사전 동의 없이 개인정보를 제3자에게 제공하지 않습니다.',
        '다만, 이용 목적 달성에 필요한 범위 내에서 외부 처리자에게 위탁하는 경우에는 그러하지 아니합니다.',
      ],
    },
    {
      title: '7. 일본 이외의 공급자 이용',
      paragraphs: [
        '클라우드 서비스, 결제 서비스 및 기타 외부 제공업체와 관련하여 귀하의 정보는 일본 외부에 위치한 기업 또는 그 계열사에서 처리할 수 있습니다.',
        '당사는 이러한 취급에 관하여 관련법령에 따라 필요한 조치를 취합니다.',
      ],
    },
    {
      title: '8. 쿠키 및 유사 기술',
      paragraphs: [
        '당사는 서비스 제공, 로그인 세션 유지, 보안 보장 및 서비스 운영에 필요한 범위 내에서 쿠키 및 유사한 기술을 사용할 수 있습니다.',
        '당사는 웹 사용량을 이해하고 마케팅 성과를 측정하기 위해 Google LLC에서 제공하는 Google Analytics 4(GA4)를 사용합니다. GA4는 쿠키 또는 유사한 식별자를 사용하여 페이지 조회수 및 가입 유입경로 활동과 같은 통계 정보를 수집할 수 있습니다. 수집된 정보는 Google의 개인정보 보호정책(https://policies.google.com/privacy)에 따라 처리됩니다.',
        '당사는 광고 전달 및 전환 측정을 위해 Meta Platforms, Inc.에서 제공하는 Meta Pixel 및 Meta Conversions API를 사용할 수 있습니다. 이러한 기술은 가입 완료, 무료 평가판 시작, 유료 구독과 같은 이벤트를 측정하고 광고 게재를 최적화하기 위해 쿠키 또는 유사한 식별자와 해시된 이메일 주소를 사용할 수 있습니다. 수집된 정보는 Meta의 개인 정보 보호 정책(https://www.facebook.com/privacy/policy/)에 따라 처리됩니다. Meta Pixel / Conversions API는 구성된 경우에만 실행됩니다.',
      ],
    },
    {
      title: '9. 보안 조치',
      paragraphs: [
        '당사는 개인정보의 누출, 멸실 또는 훼손을 방지하고 안전하게 관리하기 위해 필요하고 적절한 조치를 강구합니다.',
      ],
    },
    {
      title: '10. 공개, 정정, 삭제 및 이용정지',
      paragraphs: [
        '귀하는 법령에 따라 귀하의 개인정보에 대한 열람, 정정, 추가, 삭제, 이용정지, 기타 요구를 요구할 수 있습니다.',
        '아래 주소로 문의해 주세요. 법령에 따라 본인 여부를 확인한 후 적절하게 대응해 드리겠습니다.',
      ],
    },
    {
      title: '11. 미성년자',
      paragraphs: [
        '미성년자가 서비스를 이용하는 경우에는 필요에 따라 부모의 동의를 얻으시기 바랍니다.',
      ],
    },
    {
      title: '12. 본 정책의 변경',
      paragraphs: [
        '당사는 필요한 경우 본 정책을 변경할 수 있습니다. 중요한 변경 사항이 있는 경우 당사는 서비스 또는 기타 적절한 수단을 통해 사용자에게 알립니다.',
      ],
    },
    {
      title: '13. 연락처',
      paragraphs: [
        'KindWords LLC (Godo Kaisha KindWords)',
        'Privacy inquiries: toshiotawa@me.com',
      ],
    },
  ],
};
const LAST_UPDATED_IT_PRIVACY = '3 aprile 2026';

const webPrivacyIt: PrivacyPageCopy = {
  pageTitle: 'Informativa sulla privacy',
  lastUpdated: LAST_UPDATED_IT_PRIVACY,
  companyFooter: 'KindWords LLC (Godo Kaisha KindWords)',
  dataProtectionLine: 'Responsabile della protezione dei dati personali: Toshio Nagayoshi',
  sections: [
    {
      title: 'Nota sulla versione facente fede',
      paragraphs: [
        'Nota: questa versione italiana è fornita esclusivamente a scopo informativo. In caso di discrepanze o dubbi interpretativi, fanno legalmente fede le versioni originali in giapponese o inglese.',
      ],
    },
    {
      title: '1. Informazioni sul gestore',
      paragraphs: [
        'Nome: KindWords LLC (Godo Kaisha KindWords)',
        'Indirizzo: 1-11-6 Minami-Tokiwadai, Itabashi-ku, Tokyo 174-0072, Giappone (Lehua Minami-Tokiwadai 101)',
        'Rappresentante: Toshio Nagayoshi',
        'Contatto: toshiotawa@me.com',
      ],
    },
    {
      title: '2. Informazioni raccolte',
      paragraphs: ['Nel fornire il Servizio possiamo raccogliere le seguenti informazioni:'],
      bullets: [
        'Informazioni inserite in fase di registrazione, nelle impostazioni del profilo e in altri moduli (es. nickname, indirizzo e-mail, Paese di residenza e altri dati facoltativi)',
        'Informazioni generate o registrate durante l’uso del Servizio (es. tempi di utilizzo, progressi di apprendimento, registri di gioco, cronologia di accesso, informazioni sul dispositivo, indirizzo IP, segnalazioni di errore)',
        'Informazioni fornite volontariamente tramite richieste di supporto, sondaggi o comunicazioni',
        'Informazioni trasmesse da fornitori esterni di pagamento in relazione agli acquisti (es. stato dell’acquisto, dati dell’ordine, ID di pagamento tokenizzati, stato dell’abbonamento)',
        'Non raccogliamo né conserviamo i numeri completi delle carte di pagamento.',
      ],
    },
    {
      title: '3. Modalità di raccolta',
      paragraphs: ['Raccogliamo le informazioni nei seguenti modi:'],
      bullets: [
        'Informazioni fornite direttamente dall’utente',
        'Raccolta automatica durante l’utilizzo del Servizio',
        'Richieste di supporto e comunicazioni inviate dall’utente',
        'Integrazioni con fornitori di servizi esterni',
      ],
    },
    {
      title: '4. Finalità del trattamento',
      paragraphs: ['Utilizziamo le informazioni raccolte per le seguenti finalità:'],
      bullets: [
        'Fornire, mantenere e gestire il Servizio',
        'Verifica dell’identità, gestione dell’account e autenticazione dell’accesso',
        'Fatturazione, addebiti, rimborsi e verifica dello stato degli acquisti',
        'Assistenza clienti e risposta alle richieste',
        'Prevenzione delle frodi, gestione delle violazioni dei Termini e sicurezza',
        'Miglioramento del Servizio, sviluppo di nuove funzionalità e controllo qualità',
        'Comunicazioni importanti, avvisi di manutenzione e aggiornamenti di termini e informative',
        'Creazione e utilizzo di dati statistici in forma non idonea a identificare i singoli utenti',
      ],
    },
    {
      title: '5. Fornitori di servizi esterni',
      paragraphs: ['Per gestire il Servizio possiamo avvalerci dei seguenti fornitori esterni:'],
      bullets: [
        'Stripe / Lemon Squeezy: pagamenti, gestione acquisti e abbonamenti',
        'Supabase: database, autenticazione e backend',
        'Netlify: hosting e infrastruttura di distribuzione',
      ],
      trailingParagraphs: [
        'Possiamo affidare il trattamento delle informazioni a tali fornitori nella misura necessaria al conseguimento delle finalità indicate, stipulando accordi adeguati ed esercitando la dovuta supervisione.',
      ],
    },
    {
      title: '6. Comunicazione a terzi',
      paragraphs: [
        'Salvo quanto richiesto dalla legge, non comunichiamo dati personali a terzi senza previo consenso.',
        'Ciò non si applica tuttavia all’affidamento del trattamento a responsabili esterni nella misura necessaria alle finalità sopra indicate.',
      ],
    },
    {
      title: '7. Fornitori situati fuori dal Giappone',
      paragraphs: [
        'In relazione a servizi cloud, sistemi di pagamento e altri fornitori esterni, le informazioni possono essere trattate da società o affiliate situate al di fuori del Giappone.',
        'Adottiamo le misure necessarie in conformità alle leggi applicabili per tale trattamento.',
      ],
    },
    {
      title: '8. Cookie e tecnologie simili',
      paragraphs: [
        'Possiamo utilizzare cookie e tecnologie simili nella misura necessaria a fornire il Servizio, mantenere le sessioni di accesso, garantire la sicurezza e gestire la piattaforma.',
        'Utilizziamo Google Analytics 4 (GA4) fornito da Google LLC per comprendere l’uso del sito Web e misurare le prestazioni di marketing. GA4 può usare cookie o identificatori simili per raccogliere dati statistici quali visualizzazioni di pagina e passaggi di registrazione. I dati raccolti sono gestiti secondo l’informativa sulla privacy di Google: https://policies.google.com/privacy',
        'Possiamo utilizzare Meta Pixel e Meta Conversions API forniti da Meta Platforms, Inc. per l’erogazione di annunci e la misurazione delle conversioni. Tali tecnologie possono utilizzare cookie o identificatori simili, nonché indirizzi e-mail sottoposti a hashing, per misurare eventi come la registrazione, l’avvio di prove gratuite e gli abbonamenti a pagamento. I dati raccolti sono gestiti secondo l’informativa sulla privacy di Meta: https://www.facebook.com/privacy/policy/ Meta Pixel / Conversions API sono attivi solo se configurati.',
      ],
    },
    {
      title: '9. Misure di sicurezza',
      paragraphs: [
        'Adottiamo misure tecniche e organizzative adeguate per prevenire la divulgazione, la perdita o il danneggiamento dei dati personali e gestirli in sicurezza.',
      ],
    },
    {
      title: '10. Accesso, rettifica, cancellazione e sospensione',
      paragraphs: [
        'L’utente può richiedere l’accesso, la rettifica, l’integrazione, la cancellazione, la sospensione dell’uso o esercitare altri diritti previsti dalla legge sui propri dati personali.',
        'Per esercitare tali diritti è possibile scrivere all’indirizzo indicato di seguito; risponderemo adeguatamente previa verifica dell’identità ai sensi di legge.',
      ],
    },
    {
      title: '11. Minori',
      paragraphs: [
        'Qualora un minore utilizzi il Servizio, è necessario ottenere il consenso dei genitori o di chi esercita la responsabilità genitoriale ove richiesto.',
      ],
    },
    {
      title: '12. Modifiche alla presente Informativa',
      paragraphs: [
        'Possiamo aggiornare la presente Informativa quando necessario. In caso di modifiche rilevanti, informeremo gli utenti tramite il Servizio o altri mezzi adeguati.',
      ],
    },
    {
      title: '13. Contatti',
      paragraphs: [
        'KindWords LLC (Godo Kaisha KindWords)',
        'Richieste sulla privacy: toshiotawa@me.com',
      ],
    },
  ],
};

const iosPrivacyIt: PrivacyPageCopy = {
  pageTitle: 'Informativa sulla privacy (app iOS)',
  lastUpdated: LAST_UPDATED_IT_PRIVACY,
  companyFooter: 'KindWords LLC (Godo Kaisha KindWords)',
  dataProtectionLine: 'Responsabile della protezione dei dati personali: Toshio Nagayoshi',
  sections: [
    {
      title: 'Nota sulla versione facente fede',
      paragraphs: [
        'Nota: questa versione italiana è fornita esclusivamente a scopo informativo. In caso di discrepanze o dubbi interpretativi, fanno legalmente fede le versioni originali in giapponese o inglese.',
      ],
    },
    {
      title: '1. Informazioni sul gestore',
      paragraphs: [
        'Nome: KindWords LLC (Godo Kaisha KindWords)',
        'Indirizzo: 1-11-6 Minami-Tokiwadai, Itabashi-ku, Tokyo 174-0072, Giappone (Lehua Minami-Tokiwadai 101)',
        'Rappresentante: Toshio Nagayoshi',
        'Contatto: toshiotawa@me.com',
      ],
    },
    {
      title: '2. Informazioni raccolte',
      paragraphs: ['Nel fornire l’App possiamo raccogliere le seguenti informazioni:'],
      bullets: [
        'Informazioni inserite nella registrazione dell’account, nelle impostazioni del profilo e in altri moduli (es. nickname, indirizzo e-mail, Paese di residenza e altri dati facoltativi)',
        'Informazioni generate o registrate durante l’uso dell’App (es. tempi di utilizzo, progressi di apprendimento, registri di gioco, informazioni sul dispositivo, indirizzo IP, segnalazioni di errore)',
        'Informazioni fornite volontariamente tramite richieste di supporto',
        'Informazioni confermate tramite Apple o servizi correlati per gli acquisti in-app (es. stato dell’acquisto, identificatori di prodotto, conferma delle transazioni, stato dell’abbonamento)',
        'Non raccogliamo né conserviamo i numeri completi delle carte di pagamento.',
      ],
    },
    {
      title: '3. Modalità di raccolta',
      paragraphs: ['Raccogliamo le informazioni nei seguenti modi:'],
      bullets: [
        'Informazioni fornite direttamente dall’utente',
        'Raccolta automatica durante l’utilizzo dell’App',
        'Richieste di supporto e comunicazioni inviate dall’utente',
        'Integrazione relativa ad Apple In-App Purchase',
      ],
    },
    {
      title: '4. Finalità del trattamento',
      paragraphs: ['Utilizziamo le informazioni raccolte per le seguenti finalità:'],
      bullets: [
        'Fornire, mantenere e gestire l’App',
        'Verifica dell’identità, gestione dell’account e autenticazione dell’accesso',
        'Confermare gli acquisti in-app, concedere i diritti di accesso e gestire fatturazione e rimborsi',
        'Assistenza clienti e risposta alle richieste',
        'Prevenzione delle frodi, gestione delle violazioni dei Termini e sicurezza',
        'Miglioramento dell’App, sviluppo di nuove funzionalità e controllo qualità',
        'Comunicazioni importanti, avvisi di manutenzione e aggiornamenti di termini e informative',
        'Creazione e utilizzo di dati statistici in forma non idonea a identificare i singoli utenti',
      ],
    },
    {
      title: '5. Fornitori di servizi esterni',
      paragraphs: ['Per gestire l’App possiamo avvalerci dei seguenti fornitori esterni:'],
      bullets: [
        'Apple: distribuzione dell’app e acquisti in-app',
        'Supabase: database, autenticazione e backend',
        'Netlify e altre infrastrutture di distribuzione/gestione utilizzate: pagine web correlate, pagine di supporto, ecc.',
      ],
      trailingParagraphs: [
        'Possiamo affidare il trattamento delle informazioni a tali fornitori nella misura necessaria al conseguimento delle finalità indicate, esercitando la necessaria e adeguata supervisione.',
      ],
    },
    {
      title: '6. Comunicazione a terzi',
      paragraphs: [
        'Salvo quanto richiesto dalla legge, non comunichiamo dati personali a terzi senza previo consenso.',
        'Ciò non si applica tuttavia all’affidamento del trattamento a responsabili esterni nella misura necessaria alle finalità sopra indicate.',
      ],
    },
    {
      title: '7. Fornitori situati fuori dal Giappone',
      paragraphs: [
        'In relazione a servizi cloud e altri fornitori esterni, le informazioni possono essere trattate da società o affiliate situate al di fuori del Giappone.',
        'Adottiamo le misure necessarie in conformità alle leggi applicabili per tale trattamento.',
      ],
    },
    {
      title: '8. Analisi e pubblicità',
      paragraphs: [
        'Attualmente non integriamo SDK pubblicitari o analitici di terze parti che comportino la divulgazione di dati a terzi.',
        'Qualora in futuro introducessimo tali tecnologie, aggiorneremo la presente Informativa e le dichiarazioni su App Store Connect.',
        'L’App utilizza inoltre AdServices di Apple (attribuzione Apple Ads) per misurare quale campagna o parola chiave Apple Ads abbia portato a un’installazione, e conserva il risultato associato all’ID analitico dell’App e, dopo l’accesso, all’account, per finalità di misurazione dell’efficacia pubblicitaria e analisi, senza richiesta ATT, senza IDFA e senza tracciamento tra app diverse.',
      ],
    },
    {
      title: '9. Misure di sicurezza',
      paragraphs: [
        'Adottiamo misure tecniche e organizzative adeguate per prevenire la divulgazione, la perdita o il danneggiamento dei dati personali e gestirli in sicurezza.',
      ],
    },
    {
      title: '10. Accesso, rettifica, cancellazione e sospensione',
      paragraphs: [
        'L’utente può richiedere l’accesso, la rettifica, l’integrazione, la cancellazione, la sospensione dell’uso o esercitare altri diritti previsti dalla legge sui propri dati personali.',
        'Per esercitare tali diritti è possibile scrivere all’indirizzo indicato di seguito; risponderemo adeguatamente previa verifica dell’identità ai sensi di legge.',
      ],
    },
    {
      title: '11. Minori',
      paragraphs: [
        'Qualora un minore utilizzi l’App, è necessario ottenere il consenso dei genitori o di chi esercita la responsabilità genitoriale ove richiesto.',
      ],
    },
    {
      title: '12. Modifiche alla presente Informativa',
      paragraphs: [
        'Possiamo aggiornare la presente Informativa quando necessario. In caso di modifiche rilevanti, informeremo gli utenti all’interno dell’App, sul nostro sito Web o con altri mezzi adeguati.',
      ],
    },
    {
      title: '13. Contatti',
      paragraphs: [
        'KindWords LLC (Godo Kaisha KindWords)',
        'Richieste sulla privacy: toshiotawa@me.com',
      ],
    },
  ],
};


const iosPrivacyKo: PrivacyPageCopy = {
  pageTitle: '개인정보 보호정책(iOS 앱)',
  lastUpdated: LAST_UPDATED_KO_PRIVACY,
  companyFooter: 'KindWords LLC (Godo Kaisha KindWords)',
  dataProtectionLine: '개인정보 보호 관리자: 나가요시 토시오',
  sections: [
    {
      title: '원본 버전에 대한 안내',
      paragraphs: [
        '참고: 이 한국어 버전은 이해를 돕기 위한 안내입니다. 해석상 차이가 있거나 문구가 불명확한 경우 일본어 또는 영어 원본이 법적으로 우선합니다.',
      ],
    },
    {
      title: '1. 사업자정보',
      paragraphs: [
        'Name: KindWords LLC (Godo Kaisha KindWords)',
        '주소: 1-11-6 Minami-Tokiwadai, Itabashi-ku, Tokyo 174-0072, Japan (Lehua Minami-Tokiwadai 101)',
        '대표자 : 나가요시 토시오',
        'Contact: toshiotawa@me.com',
      ],
    },
    {
      title: '2. 당사가 수집하는 정보',
      paragraphs: ['당사는 앱 제공 과정에서 다음과 같은 정보를 수집할 수 있습니다.'],
      bullets: [
        '계정 등록, 프로필 설정 및 기타 양식에 입력된 정보(예: 닉네임, 이메일 주소, 거주 국가 및 기타 선택 정보)',
        '앱 사용을 통해 생성되거나 기록되는 정보(예: 사용 시간, 학습 진행 상황, 플레이 로그, 기기 정보, IP 주소, 오류 정보)',
        '문의를 통해 자발적으로 제공되는 정보',
        '인앱 구매와 관련하여 Apple 또는 관련 서비스를 통해 확인하는 정보(예: 구매 상태, 제품 식별자, 거래 확인, 구독 상태)',
        '우리는 전체 지불 카드 번호를 얻거나 보유하지 않습니다.',
      ],
    },
    {
      title: '3. 정보 수집 방법',
      paragraphs: ['당사는 다음과 같은 방법으로 정보를 수집합니다.'],
      bullets: [
        '귀하가 제공하는 정보',
        '앱 이용 시 자동 수집',
        '귀하의 문의 및 연락',
        'Apple In-App 구매 관련 통합',
      ],
    },
    {
      title: '4. 이용 목적',
      paragraphs: ['당사는 수집한 정보를 다음의 목적을 위해 이용합니다.'],
      bullets: [
        '앱의 제공, 유지, 운영을 위해',
        '본인확인, 계정관리, 로그인 인증을 위해',
        '인앱 구매 확인, 권한 부여, 청구 및 환불 처리',
        '문의사항에 대한 지원 및 답변을 위해',
        '사기방지, 약관위반 대응 및 보안 확보를 위해',
        '앱 개선, 새로운 기능 개발 및 품질 향상을 위해',
        '중요한 공지사항, 유지보수 정보, 약관 및 정책 변경 사항에 대해',
        '개인을 식별할 수 없는 형태로 통계정보를 작성·이용하는 경우',
      ],
    },
    {
      title: '5. 외부 서비스 제공자',
      paragraphs: [
        '당사는 앱을 운영함에 있어 다음과 같은 외부 공급자를 이용할 수 있습니다.',
      ],
      bullets: [
        'Apple: 앱 배포 및 인앱 구매',
        'Supabase: 데이터베이스, 인증, 백엔드',
        '당사가 사용하는 Netlify 및 기타 제공/운영 인프라: 관련 웹페이지, 지원 페이지 등',
      ],
      trailingParagraphs: [
        '당사는 사용 목적을 달성하는 데 필요한 범위 내에서 이러한 제공자에게 정보 처리를 위탁할 수 있습니다. 이러한 경우 당사는 필요하고 적절한 감독을 실시합니다.',
      ],
    },
    {
      title: '6. 제3자 공개',
      paragraphs: [
        '당사는 법률에 규정된 경우를 제외하고 사전 동의 없이 개인정보를 제3자에게 제공하지 않습니다.',
        '다만, 이용 목적 달성에 필요한 범위 내에서 외부 처리자에게 위탁하는 경우에는 그러하지 아니합니다.',
      ],
    },
    {
      title: '7. 일본 이외의 공급자 이용',
      paragraphs: [
        '클라우드 서비스 및 기타 외부 제공업체와 관련하여 귀하의 정보는 일본 외부에 위치한 기업 또는 계열사에서 처리할 수 있습니다.',
        '당사는 이러한 취급에 관하여 관련법령에 따라 필요한 조치를 취합니다.',
      ],
    },
    {
      title: '8. 분석 및 광고',
      paragraphs: [
        '당사는 현재 제3자 공개와 관련된 제3자 광고 SDK 또는 분석 SDK를 통합하지 않습니다.',
        '향후 그러한 기술을 도입하게 되면 본 정책과 App Store Connect 공개 내용을 업데이트할 것입니다.',
        '또한 본 앱은 어떤 Apple Ads 캠페인이나 키워드가 설치로 이어졌는지 측정하기 위해 Apple의 AdServices(Apple Ads 어트리뷰션)를 사용하며, 그 결과를 앱의 분석 ID 및 로그인 후 계정과 연결하여 광고 효과 측정과 분석 목적으로 저장합니다. 이 과정에서는 ATT 프롬프트 표시, IDFA 수집 또는 앱 간 추적을 수행하지 않습니다.',
      ],
    },
    {
      title: '9. 보안 조치',
      paragraphs: [
        '당사는 개인정보의 누출, 멸실 또는 훼손을 방지하고 안전하게 관리하기 위해 필요하고 적절한 조치를 강구합니다.',
      ],
    },
    {
      title: '10. 공개, 정정, 삭제 및 이용정지',
      paragraphs: [
        '귀하는 법령에 따라 귀하의 개인정보에 대한 열람, 정정, 추가, 삭제, 이용정지, 기타 요구를 요구할 수 있습니다.',
        '아래 주소로 문의해 주세요. 법령에 따라 본인 여부를 확인한 후 적절하게 대응해 드리겠습니다.',
      ],
    },
    {
      title: '11. 미성년자',
      paragraphs: [
        '미성년자가 앱을 사용하는 경우에는 필요에 따라 부모의 동의를 얻으십시오.',
      ],
    },
    {
      title: '12. 본 정책의 변경',
      paragraphs: [
        '당사는 필요한 경우 본 정책을 변경할 수 있습니다. 중요한 변경 사항이 있는 경우 당사는 앱 내, 당사 웹사이트 또는 기타 적절한 수단을 통해 사용자에게 알립니다.',
      ],
    },
    {
      title: '13. 연락처',
      paragraphs: [
        'KindWords LLC (Godo Kaisha KindWords)',
        'Privacy inquiries: toshiotawa@me.com',
      ],
    },
  ],
};

const iosPrivacyFr: PrivacyPageCopy = {
  pageTitle: 'Politique de confidentialité (app iOS)',
  lastUpdated: LAST_UPDATED_FR,
  companyFooter: 'KindWords LLC (Godo Kaisha KindWords)',
  dataProtectionLine: 'Responsable de la protection des données : Toshio Nagayoshi',
  sections: [
    {
      title: 'Note relative à la version faisant foi',
      paragraphs: [
        'Note : cette version française est fournie à titre indicatif. En cas de divergence ou de doute, les versions originales japonaise ou anglaise font juridiquement foi.',
      ],
    },
    {
      title: '1. Informations sur l’éditeur',
      paragraphs: [
        'Nom : KindWords LLC (Godo Kaisha KindWords)',
        'Adresse : 1-11-6 Minami-Tokiwadai, Itabashi-ku, Tokyo 174-0072, Japon (Lehua Minami-Tokiwadai 101)',
        'Représentant : Toshio Nagayoshi',
        'Contact : toshiotawa@me.com',
      ],
    },
    {
      title: '2. Données collectées',
      paragraphs: ['Informations de profil, données d’usage et progression, demandes de support, et confirmations d’achats intégrés via Apple (jamais vos numéros de carte bancaire).'],
    },
    {
      title: '3. Méthodes de collecte',
      paragraphs: ['Saisie directe, collecte automatique dans l’app, support et Apple In-App Purchase.'],
    },
    {
      title: '4. Finalités',
      paragraphs: ['Exploitation de l’app, authentification, validation d’achats, support, sécurité, amélioration et statistiques anonymisées.'],
    },
    {
      title: '5. Prestataires externes',
      paragraphs: ['Apple (distribution et achats intégrés), Supabase (base de données / authentification), Netlify (pages web associées).'],
    },
    {
      title: '6. Partage avec des tiers',
      paragraphs: ['Aucun partage sans consentement, hors obligations légales ou sous-traitance nécessaire.'],
    },
    {
      title: '7. Prestataires hors du Japon',
      paragraphs: ['Des prestataires situés hors du Japon peuvent traiter les données conformément aux lois applicables.'],
    },
    {
      title: '8. SDK publicitaires ou analytiques',
      paragraphs: [
        'Aucun SDK publicitaire ou analytique tiers avec partage de données n’est actuellement intégré à l’app iOS.',
        'L’application utilise toutefois AdServices d’Apple (attribution Apple Ads) pour mesurer quelle campagne ou quel mot-clé Apple Ads a conduit à une installation. Le résultat est enregistré en lien avec l’identifiant analytique de l’application et, après connexion, avec votre compte, à des fins de mesure de l’efficacité publicitaire et d’analyse, sans invite ATT, sans IDFA et sans suivi inter-applications.',
      ],
    },
    {
      title: '9. Sécurité',
      paragraphs: ['Nous appliquons des mesures appropriées pour sécuriser vos données personnelles.'],
    },
    {
      title: '10. Vos droits',
      paragraphs: ['Contactez-nous à toshiotawa@me.com pour exercer vos droits légaux.'],
    },
    {
      title: '11. Mineurs',
      paragraphs: ['Les mineurs doivent obtenir l’accord parental si nécessaire.'],
    },
    {
      title: '12. Modifications',
      paragraphs: ['Toute modification importante sera annoncée dans l’app ou sur le site web.'],
    },
    {
      title: '13. Contact',
      paragraphs: ['KindWords LLC (Godo Kaisha KindWords)', 'Confidentialité : toshiotawa@me.com'],
    },
  ],
};

const LAST_UPDATED_ES_PRIVACY = '3 de abril de 2026';

const webPrivacyEs: PrivacyPageCopy = {
  pageTitle: 'Política de privacidad',
  lastUpdated: LAST_UPDATED_ES_PRIVACY,
  companyFooter: 'KindWords LLC (Godo Kaisha KindWords)',
  dataProtectionLine: 'Responsable de protección de datos personales: Toshio Nagayoshi',
  sections: [
    {
      title: 'Nota sobre el original',
      paragraphs: [
        'Nota: esta versión en español es orientativa. Si hay diferencias de interpretación o texto poco claro, prevalecen los originales en japonés o inglés.',
      ],
    },
    {
      title: '1. Información del operador',
      paragraphs: [
        'Nombre: KindWords LLC (Godo Kaisha KindWords)',
        'Dirección: 1-11-6 Minami-Tokiwadai, Itabashi-ku, Tokyo 174-0072, Japón (Lehua Minami-Tokiwadai 101)',
        'Representante: Toshio Nagayoshi',
        'Contacto: toshiotawa@me.com',
      ],
    },
    {
      title: '2. Información que recopilamos',
      paragraphs: ['Podemos recopilar la siguiente información al prestar el Servicio:'],
      bullets: [
        'Información introducida en el registro, configuración del perfil y otros formularios (p. ej., apodo, correo electrónico, país de residencia y otros datos opcionales)',
        'Información generada o registrada mediante el uso del Servicio (p. ej., tiempos de uso, progreso de aprendizaje, registros de juego, historial de acceso, información del dispositivo, dirección IP, registros de errores)',
        'Información proporcionada voluntariamente mediante consultas, encuestas o soporte',
        'Información facilitada por proveedores externos de pago en relación con los pagos (p. ej., estado de compra, datos del pedido, IDs de pago tokenizados, estado de la suscripción)',
        'No obtenemos ni almacenamos números completos de tarjetas de pago.',
      ],
    },
    {
      title: '3. Cómo recopilamos la información',
      paragraphs: ['Recopilamos información por los siguientes medios:'],
      bullets: [
        'Información proporcionada directamente por ti',
        'Recopilación automática cuando utilizas el Servicio',
        'Consultas y comunicaciones que nos envías',
        'Integración con proveedores de servicios externos',
      ],
    },
    {
      title: '4. Finalidades del tratamiento',
      paragraphs: ['Utilizamos la información recopilada para las siguientes finalidades:'],
      bullets: [
        'Prestar, mantener y operar el Servicio',
        'Verificación de identidad, gestión de cuentas y autenticación de inicio de sesión',
        'Facturación, cobros, reembolsos y confirmación del estado de compra',
        'Soporte técnico y respuesta a consultas',
        'Prevenir fraudes, responder a infracciones de los Términos y garantizar la seguridad',
        'Mejorar el Servicio, desarrollar nuevas funciones y elevar la calidad',
        'Enviar avisos importantes, información de mantenimiento y cambios en términos o políticas',
        'Crear y utilizar información estadística de forma que no identifique a personas concretas',
      ],
    },
    {
      title: '5. Proveedores de servicios externos',
      paragraphs: ['Podemos utilizar los siguientes proveedores externos para operar el Servicio:'],
      bullets: [
        'Stripe / Lemon Squeezy: pagos, gestión de compras y gestión de suscripciones',
        'Supabase: base de datos, autenticación y backend',
        'Netlify: alojamiento e infraestructura de distribución',
      ],
      trailingParagraphs: [
        'Podemos encargar el tratamiento de la información a estos proveedores en la medida necesaria para cumplir las finalidades indicadas, formalizando acuerdos adecuados y ejerciendo la supervisión necesaria.',
      ],
    },
    {
      title: '6. Comunicación a terceros',
      paragraphs: [
        'Salvo cuando la ley lo exija, no facilitamos datos personales a terceros sin consentimiento previo.',
        'No obstante, esto no se aplica al encargo de tratamiento a proveedores externos en la medida necesaria para las finalidades de uso.',
      ],
    },
    {
      title: '7. Proveedores fuera de Japón',
      paragraphs: [
        'En relación con servicios en la nube, servicios de pago y otros proveedores externos, tu información puede ser tratada por empresas o filiales ubicadas fuera de Japón.',
        'Adoptamos las medidas necesarias conforme a la legislación aplicable respecto a dicho tratamiento.',
      ],
    },
    {
      title: '8. Cookies y tecnologías similares',
      paragraphs: [
        'Podemos utilizar cookies y tecnologías similares en la medida necesaria para prestar el Servicio, mantener sesiones iniciadas, garantizar la seguridad y operar el Servicio.',
        'Utilizamos Google Analytics 4 (GA4), proporcionado por Google LLC, para comprender el uso de la web y medir el rendimiento de marketing. GA4 puede usar cookies o identificadores similares para recopilar datos estadísticos como vistas de página y actividad del proceso de registro. La información recopilada se rige por la política de privacidad de Google: https://policies.google.com/privacy',
        'Podemos utilizar Meta Pixel y la API de conversiones de Meta, proporcionados por Meta Platforms, Inc., para la entrega de anuncios y la medición de conversiones. Estas tecnologías pueden usar cookies o identificadores similares, así como correos electrónicos con hash, para medir eventos como registros completados, inicios de prueba gratuita y suscripciones de pago. La información recopilada se rige por la política de privacidad de Meta: https://www.facebook.com/privacy/policy/ Meta Pixel / API de conversiones solo se ejecutan cuando están configurados.',
      ],
    },
    {
      title: '9. Medidas de seguridad',
      paragraphs: [
        'Aplicamos medidas necesarias y adecuadas para prevenir filtraciones, pérdidas o daños de datos personales y gestionarlos de forma segura.',
      ],
    },
    {
      title: '10. Acceso, rectificación, eliminación y suspensión de uso',
      paragraphs: [
        'Puedes solicitar el acceso, rectificación, adición, eliminación, suspensión de uso u otras peticiones sobre tus datos personales conforme a la ley.',
        'Contáctanos en la dirección indicada más abajo; responderemos adecuadamente tras verificar tu identidad conforme a la ley.',
      ],
    },
    {
      title: '11. Menores de edad',
      paragraphs: [
        'Si un menor utiliza el Servicio, deberá contar con el consentimiento de sus padres o tutores legales cuando sea necesario.',
      ],
    },
    {
      title: '12. Cambios en esta Política',
      paragraphs: [
        'Podemos modificar esta Política cuando sea necesario. En caso de cambios importantes, lo notificaremos a través del Servicio o por otros medios adecuados.',
      ],
    },
    {
      title: '13. Contacto',
      paragraphs: [
        'KindWords LLC (Godo Kaisha KindWords)',
        'Consultas sobre privacidad: toshiotawa@me.com',
      ],
    },
  ],
};

const iosPrivacyEs: PrivacyPageCopy = {
  pageTitle: 'Política de privacidad (app iOS)',
  lastUpdated: LAST_UPDATED_ES_PRIVACY,
  companyFooter: 'KindWords LLC (Godo Kaisha KindWords)',
  dataProtectionLine: 'Responsable de protección de datos personales: Toshio Nagayoshi',
  sections: [
    {
      title: 'Nota sobre el original',
      paragraphs: [
        'Nota: esta versión en español es orientativa. Si hay diferencias de interpretación o texto poco claro, prevalecen los originales en japonés o inglés.',
      ],
    },
    {
      title: '1. Información del operador',
      paragraphs: [
        'Nombre: KindWords LLC (Godo Kaisha KindWords)',
        'Dirección: 1-11-6 Minami-Tokiwadai, Itabashi-ku, Tokyo 174-0072, Japón (Lehua Minami-Tokiwadai 101)',
        'Representante: Toshio Nagayoshi',
        'Contacto: toshiotawa@me.com',
      ],
    },
    {
      title: '2. Información que recopilamos',
      paragraphs: ['Podemos recopilar la siguiente información al prestar la App:'],
      bullets: [
        'Información introducida en el registro de cuenta, configuración del perfil y otros formularios (p. ej., apodo, correo electrónico, país de residencia y otros datos opcionales)',
        'Información generada o registrada mediante el uso de la App (p. ej., tiempos de uso, progreso de aprendizaje, registros de juego, información del dispositivo, dirección IP, registros de errores)',
        'Información proporcionada voluntariamente mediante consultas',
        'Información que confirmamos a través de Apple o servicios relacionados respecto a compras dentro de la app (p. ej., estado de compra, identificadores de producto, confirmación de transacciones, estado de la suscripción)',
        'No obtenemos ni almacenamos números completos de tarjetas de pago.',
      ],
    },
    {
      title: '3. Cómo recopilamos la información',
      paragraphs: ['Recopilamos información por los siguientes medios:'],
      bullets: [
        'Información proporcionada directamente por ti',
        'Recopilación automática cuando utilizas la App',
        'Consultas y comunicaciones que nos envías',
        'Integración relacionada con Apple In-App Purchase',
      ],
    },
    {
      title: '4. Finalidades del tratamiento',
      paragraphs: ['Utilizamos la información recopilada para las siguientes finalidades:'],
      bullets: [
        'Prestar, mantener y operar la App',
        'Verificación de identidad, gestión de cuentas y autenticación de inicio de sesión',
        'Confirmar compras dentro de la app, conceder permisos de acceso y gestionar cobros y reembolsos',
        'Soporte técnico y respuesta a consultas',
        'Prevenir fraudes, responder a infracciones de los Términos y garantizar la seguridad',
        'Mejorar la App, desarrollar nuevas funciones y elevar la calidad',
        'Enviar avisos importantes, información de mantenimiento y cambios en términos o políticas',
        'Crear y utilizar información estadística de forma que no identifique a personas concretas',
      ],
    },
    {
      title: '5. Proveedores de servicios externos',
      paragraphs: ['Podemos utilizar los siguientes proveedores externos para operar la App:'],
      bullets: [
        'Apple: distribución de la app y compras dentro de la app',
        'Supabase: base de datos, autenticación y backend',
        'Netlify y otra infraestructura de distribución/operaciones utilizada: páginas web relacionadas, páginas de soporte, etc.',
      ],
      trailingParagraphs: [
        'Podemos encargar el tratamiento de la información a estos proveedores en la medida necesaria para cumplir las finalidades indicadas, ejerciendo la supervisión necesaria y adecuada.',
      ],
    },
    {
      title: '6. Comunicación a terceros',
      paragraphs: [
        'Salvo cuando la ley lo exija, no facilitamos datos personales a terceros sin consentimiento previo.',
        'No obstante, esto no se aplica al encargo de tratamiento a proveedores externos en la medida necesaria para las finalidades de uso.',
      ],
    },
    {
      title: '7. Proveedores fuera de Japón',
      paragraphs: [
        'En relación con servicios en la nube y otros proveedores externos, tu información puede ser tratada por empresas o filiales ubicadas fuera de Japón.',
        'Adoptamos las medidas necesarias conforme a la legislación aplicable respecto a dicho tratamiento.',
      ],
    },
    {
      title: '8. Analítica y publicidad',
      paragraphs: [
        'Actualmente no integramos SDKs publicitarios ni de analítica de terceros que impliquen la divulgación de datos a terceros.',
        'Si en el futuro incorporamos dichas tecnologías, actualizaremos esta Política y la información en App Store Connect.',
        'Asimismo, la App utiliza AdServices de Apple (atribución de Apple Ads) para medir qué campaña o palabra clave de Apple Ads dio lugar a una instalación, y almacena el resultado vinculado al ID analítico de la App y, tras iniciar sesión, a la cuenta, para la medición de la eficacia publicitaria y analítica, sin aviso de ATT, sin IDFA y sin seguimiento entre aplicaciones.',
      ],
    },
    {
      title: '9. Medidas de seguridad',
      paragraphs: [
        'Aplicamos medidas necesarias y adecuadas para prevenir filtraciones, pérdidas o daños de datos personales y gestionarlos de forma segura.',
      ],
    },
    {
      title: '10. Acceso, rectificación, eliminación y suspensión de uso',
      paragraphs: [
        'Puedes solicitar el acceso, rectificación, adición, eliminación, suspensión de uso u otras peticiones sobre tus datos personales conforme a la ley.',
        'Contáctanos en la dirección indicada más abajo; responderemos adecuadamente tras verificar tu identidad conforme a la ley.',
      ],
    },
    {
      title: '11. Menores de edad',
      paragraphs: [
        'Si un menor utiliza la App, deberá contar con el consentimiento de sus padres o tutores legales cuando sea necesario.',
      ],
    },
    {
      title: '12. Cambios en esta Política',
      paragraphs: [
        'Podemos modificar esta Política cuando sea necesario. En caso de cambios importantes, lo notificaremos dentro de la App, en nuestro sitio web o por otros medios adecuados.',
      ],
    },
    {
      title: '13. Contacto',
      paragraphs: [
        'KindWords LLC (Godo Kaisha KindWords)',
        'Consultas sobre privacidad: toshiotawa@me.com',
      ],
    },
  ],
};

const PRIVACY_COPY: Record<PrivacyVariant, Partial<Record<TermsLocale, PrivacyPageCopy>> & { ja: PrivacyPageCopy; en: PrivacyPageCopy }> = {
  web: {
    ja: webPrivacyJa,
    en: webPrivacyEn,
    de: webPrivacyDe,
    fr: webPrivacyFr,
    ko: webPrivacyKo,
    'zh-Hant': webPrivacyZhHant,
    it: webPrivacyIt,
    es: webPrivacyEs,
  },
  ios: {
    ja: iosPrivacyJa,
    en: iosPrivacyEn,
    de: iosPrivacyDe,
    fr: iosPrivacyFr,
    ko: iosPrivacyKo,
    'zh-Hant': iosPrivacyZhHant,
    it: iosPrivacyIt,
    es: iosPrivacyEs,
  },
};

export interface GetPrivacyContentOptions {
  variant: PrivacyVariant;
  locale: TermsLocale;
}

export const getPrivacyPageCopy = ({ variant, locale }: GetPrivacyContentOptions): PrivacyPageCopy =>
  PRIVACY_COPY[variant][locale] ?? PRIVACY_COPY[variant].en;
