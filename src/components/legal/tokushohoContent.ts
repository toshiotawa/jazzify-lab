import type { TermsLocale } from '@/components/legal/termsContent';

export type TokushohoVariant = 'web' | 'ios';

export interface TokushohoEntry {
  label: string;
  value: string;
  href?: string;
}

export interface TokushohoPageCopy {
  pageTitle: string;
  subtitle: string;
  supplementalHeading: string;
  entries: TokushohoEntry[];
  supplementalEntries: TokushohoEntry[];
  backButtonLabel: string;
  backButtonAria: string;
  seo: {
    title: string;
    description: string;
  };
}

const WEB_TOKUSHOHO_JA: TokushohoPageCopy = {
  pageTitle: '特定商取引法に基づく表記（ウェブ版）',
  subtitle: 'Stripe または Lemon Squeezy を利用したウェブサイトからのお申込みに適用されます。',
  supplementalHeading: '補足情報',
  backButtonLabel: '← 戻る',
  backButtonAria: '前のページに戻る',
  seo: {
    title: '特定商取引法に基づく表記（ウェブ版）— Jazzify',
    description:
      'Jazzify ウェブ版（Stripe / Lemon Squeezy 決済）の特定商取引法に基づく表記。事業者情報、価格、支払方法、解約条件などを掲載しています。',
  },
  entries: [
    { label: '事業者', value: '合同会社KindWords' },
    { label: '販売責任者', value: '永吉俊雄' },
    { label: '所在地', value: '〒174-0072 東京都板橋区南常盤台1-11-6 レフア南常盤台101' },
    {
      label: '連絡先',
      value: 'ご連絡はメールにて承ります。',
      href: 'mailto:toshiotawa@me.com',
    },
    { label: 'URL', value: 'https://jazzify.jp/', href: 'https://jazzify.jp/' },
    {
      label: '販売価格',
      value:
        'ライブラリ：月額2,980円（税込） / ライブラリ＋レッスン：月額5,980円（税込）（既存のStripe月額ライブラリ会員からの即時アップグレード時は残期間分の差額を日割り請求）※年額プラン（34,800円（税込））は新規受付を終了しており、既存契約者のみ継続・月額プランへの変更が可能です。新規のお申込みは、日本国内ではライブラリ＋レッスンプラン、日本国外ではライブラリプランのみ受け付けます。',
    },
    {
      label: '商品代金以外の必要料金',
      value: 'インターネット接続に伴う通信料、決済手数料等はお客様のご負担となります。',
    },
    {
      label: '支払方法',
      value: 'クレジットカード等による決済（Stripe または Lemon Squeezy を利用した自動継続課金）',
    },
    {
      label: '支払時期',
      value:
        'ライブラリ単体および既存ライブラリ会員によるレッスン追加申込は申込完了日に初回料金が課金され、以降は1か月ごとに自動更新されます。無料プラン（Free会員）からのライブラリ＋レッスン初回同時申込時は、当社所定の条件に該当する場合（過去の無料トライアル未利用等）に7日間の無料トライアル期間が付与され、トライアル終了日の翌日に初回料金が課金されます（期間中の解約で料金は発生しません）。',
    },
    {
      label: '引渡し時期',
      value: 'お申込み完了後、速やかにアカウントへサービスを提供します（トライアル期間中も同様）。',
    },
    {
      label: '返品・キャンセル',
      value:
        'デジタルコンテンツの性質上、法令上必要な場合を除き、支払済み料金の返金には応じられません。',
    },
    {
      label: '中途解約・退会について',
      value:
        '次回更新日の前までに所定の方法で解約手続を完了してください。解約後も既に支払済みの利用期間の満了まではサービスをご利用いただけます。',
    },
    {
      label: '動作環境',
      value:
        '最新のGoogle Chrome、Microsoft Edge、またはSafariが利用可能なPC/タブレット環境、並びに安定したインターネット接続が必要です。',
    },
    {
      label: '特別な販売条件',
      value: '未成年の方は保護者の同意を得た上でご利用ください。日本国外からのご利用に際しては現地法令を遵守してください。',
    },
  ],
  supplementalEntries: [
    {
      label: 'サポート体制',
      value: '原則としてメールサポートにて対応いたします。内容により回答までお時間をいただく場合があります。',
    },
  ],
};

const WEB_TOKUSHOHO_EN: TokushohoPageCopy = {
  pageTitle: 'Legal Notice (Specified Commercial Transactions Act) — Web',
  subtitle: 'Applies to subscriptions purchased through the Jazzify website via Stripe or Lemon Squeezy.',
  supplementalHeading: 'Additional information',
  backButtonLabel: '← Back',
  backButtonAria: 'Go back to the previous page',
  seo: {
    title: 'Legal Notice (Web) — Jazzify',
    description:
      'Legal notice for Jazzify web subscriptions (Stripe / Lemon Squeezy). Seller information, pricing, payment methods, cancellation, and delivery terms.',
  },
  entries: [
    { label: 'Seller', value: 'KindWords LLC (Godo Kaisha KindWords)' },
    { label: 'Sales manager', value: 'Toshio Tawa' },
    {
      label: 'Address',
      value: 'Reffa Minami-Tokiwadai 101, 1-11-6 Minami-Tokiwadai, Itabashi-ku, Tokyo 174-0072, Japan',
    },
    {
      label: 'Contact',
      value: 'Please contact us by email.',
      href: 'mailto:toshiotawa@me.com',
    },
    { label: 'URL', value: 'https://en.jazzify.jp/', href: 'https://en.jazzify.jp/' },
    {
      label: 'Price',
      value:
        'Library: ¥2,980/month (tax included) or $12.99/month. Library + Lesson: ¥5,980/month (tax included) (existing monthly Stripe Library members can upgrade immediately with the prorated difference billed at the time of upgrade). Billing currency depends on your account region. Annual plans (¥34,800/year or $99.99/year) are closed to new signups; existing annual subscribers continue until cancelled or switched to monthly. New signups are limited to Library + Lesson in Japan and to Library outside Japan.',
    },
    {
      label: 'Fees other than product price',
      value: 'Internet connection fees and payment processing fees are borne by the customer.',
    },
    {
      label: 'Payment method',
      value: 'Credit card and other methods via Stripe or Lemon Squeezy recurring billing.',
    },
    {
      label: 'Payment timing',
      value:
        'Standalone Library signups are billed on the date of signup and renew monthly. Upgrades from an existing monthly Stripe Library plan to Library + Lesson are billed immediately for the prorated difference and renew monthly. Eligible first-time Library + Lesson signups from a Free account (who have not previously used a free trial) may receive a 7-day free trial; if you cancel before the trial ends, no charge applies. After the trial, billing starts on the next day and renews monthly.',
    },
    {
      label: 'Service delivery',
      value: 'Access is provided to your account promptly after signup (including during any free trial).',
    },
    {
      label: 'Returns and refunds',
      value:
        'Due to the nature of digital content, paid fees are generally non-refundable except where required by applicable law.',
    },
    {
      label: 'Cancellation',
      value:
        'Cancel before the next renewal date using the method described in your account. You may continue using the service until the end of the paid period.',
    },
    {
      label: 'System requirements',
      value:
        'A recent version of Google Chrome, Microsoft Edge, or Safari on PC/tablet, plus a stable internet connection.',
    },
    {
      label: 'Special conditions',
      value: 'Minors must use the service with a guardian’s consent. Users outside Japan must comply with local laws.',
    },
  ],
  supplementalEntries: [
    {
      label: 'Support',
      value: 'We primarily provide support by email. Response times may vary depending on the inquiry.',
    },
  ],
};

const IOS_TOKUSHOHO_JA: TokushohoPageCopy = {
  pageTitle: '特定商取引法に基づく表記（iOSアプリ版）',
  subtitle:
    'App Store 経由のアプリ内課金によるお申込みに関する情報です。ウェブ版（Stripe / Lemon Squeezy）でのお申込みは、別途「特定商取引法に基づく表記（ウェブ版）」をご確認ください。',
  supplementalHeading: '補足情報',
  backButtonLabel: '← 戻る',
  backButtonAria: '前のページに戻る',
  seo: {
    title: '特定商取引法に基づく表記（iOSアプリ版）— Jazzify',
    description:
      'Jazzify iOSアプリ（App Store アプリ内課金）の特定商取引法に基づく表記。販売方法、支払、解約、返金に関する情報です。',
  },
  entries: [
    { label: '事業者', value: '合同会社KindWords' },
    { label: '販売責任者', value: '永吉俊雄' },
    { label: '所在地', value: '〒174-0072 東京都板橋区南常盤台1-11-6 レフア南常盤台101' },
    {
      label: '連絡先',
      value: 'ご連絡はメールにて承ります。',
      href: 'mailto:toshiotawa@me.com',
    },
    { label: 'URL', value: 'https://jazzify.jp/', href: 'https://jazzify.jp/' },
    {
      label: '販売方法',
      value:
        '本アプリの有料プランは、ライブラリプラン（月額）および上位プランであるライブラリ＋レッスンプラン（月額）の2種類で、いずれもApple Inc.が運営するApp Storeを通じたアプリ内課金（In-App Purchase）の自動更新サブスクリプションにより提供されます。なお、年額ライブラリプランは新規受付を終了しており、既存の年額契約者のみ継続および月額プランへの変更が可能です。価格は利用時点のApp Store上の表示に従います。新規のお申込みは、日本国内ではライブラリ＋レッスンプラン、日本国外ではライブラリプランのみ受け付けます。',
    },
    {
      label: '無料トライアル',
      value:
        '7日間の無料トライアルは、ライブラリ＋レッスンプランを初回お申し込みの場合に限り対象となります。同一サブスクリプショングループで過去に有料プラン・無料体験を利用済みの場合は対象外となり、実際の資格判定および内容はAppleの判定ならびに利用時点のApp Store上の表示に従います。',
    },
    {
      label: '支払方法',
      value: 'Apple IDに登録された決済手段に基づき、Appleの定める方法により課金されます。',
    },
    {
      label: '解約・管理',
      value:
        'サブスクリプションの管理、解約、請求に関する手続は、Apple AccountまたはApp Storeのサブスクリプション設定画面に従ってください。',
    },
    {
      label: '返金',
      value: '返金の可否および手続は、Appleの定める条件および運用に従います。',
    },
    {
      label: '引渡し時期',
      value: '購入が有効化された後、速やかに本アプリ上でサービスを提供します。',
    },
    {
      label: '動作環境',
      value: 'Appleが定める対応OS・端末上で、本アプリをインストールし、安定したインターネット接続が可能な環境が必要です。',
    },
    {
      label: '特別な販売条件',
      value: '未成年の方は保護者の同意を得た上でご利用ください。日本国外からのご利用に際しては現地法令を遵守してください。',
    },
  ],
  supplementalEntries: [],
};

const IOS_TOKUSHOHO_EN: TokushohoPageCopy = {
  pageTitle: 'Legal Notice (Specified Commercial Transactions Act) — iOS App',
  subtitle:
    'Information for subscriptions purchased through the App Store (In-App Purchase). For web subscriptions via Stripe or Lemon Squeezy, see the Web Legal Notice.',
  supplementalHeading: 'Additional information',
  backButtonLabel: '← Back',
  backButtonAria: 'Go back to the previous page',
  seo: {
    title: 'Legal Notice (iOS App) — Jazzify',
    description:
      'Legal notice for Jazzify iOS app subscriptions via the App Store. Sales method, payment, cancellation, and refund information.',
  },
  entries: [
    { label: 'Seller', value: 'KindWords LLC (Godo Kaisha KindWords)' },
    { label: 'Sales manager', value: 'Toshio Tawa' },
    {
      label: 'Address',
      value: 'Reffa Minami-Tokiwadai 101, 1-11-6 Minami-Tokiwadai, Itabashi-ku, Tokyo 174-0072, Japan',
    },
    {
      label: 'Contact',
      value: 'Please contact us by email.',
      href: 'mailto:toshiotawa@me.com',
    },
    { label: 'URL', value: 'https://en.jazzify.jp/', href: 'https://en.jazzify.jp/' },
    {
      label: 'Sales method',
      value:
        'Paid plans in the App are the Library Plan (monthly) and the higher-tier Library + Lesson Plan (monthly), both sold as auto-renewing subscriptions through In-App Purchase on the App Store operated by Apple Inc. The annual Library Plan is closed to new signups; only existing annual subscribers may continue it or switch to a monthly plan. Displayed prices and billing currency follow the App Store display at the time of purchase. New signups are limited to Library + Lesson in Japan and to Library outside Japan.',
    },
    {
      label: 'Free trial',
      value:
        'A 7-day free trial is available only for eligible first-time signups to the Library + Lesson Plan. Users who have previously used a paid plan or free trial in the same subscription group are not eligible. Eligibility and terms follow Apple’s determination and the App Store display at the time of purchase.',
    },
    {
      label: 'Payment method',
      value: 'Billed through the payment method on your Apple ID, per Apple’s terms.',
    },
    {
      label: 'Cancellation and management',
      value:
        'Manage or cancel your subscription in your Apple Account or App Store subscription settings. Deleting the app does not cancel billing.',
    },
    {
      label: 'Refunds',
      value: 'Refund eligibility and procedures follow Apple’s policies. We may not be able to issue refunds directly.',
    },
    {
      label: 'Service delivery',
      value: 'Access is provided in the app promptly after purchase is activated (including during any free trial).',
    },
    {
      label: 'System requirements',
      value: 'Compatible Apple OS and device with the app installed and a stable internet connection.',
    },
    {
      label: 'Special conditions',
      value: 'Minors must use the service with a guardian’s consent. Users outside Japan must comply with local laws.',
    },
  ],
  supplementalEntries: [],
};

const IOS_TOKUSHOHO_DE: TokushohoPageCopy = {
  pageTitle: 'Rechtliche Hinweise (Specified Commercial Transactions Act) — iOS-App',
  subtitle:
    'Hinweis: Im Zweifel sind die japanische bzw. englische Originalfassung rechtlich maßgeblich. Informationen für Abonnements über den App Store (In-App-Kauf). Für Web-Abonnements über Stripe oder Lemon Squeezy siehe die rechtlichen Hinweise für das Web.',
  supplementalHeading: 'Weitere Informationen',
  backButtonLabel: '← Zurück',
  backButtonAria: 'Zur vorherigen Seite zurückkehren',
  seo: {
    title: 'Rechtliche Hinweise (iOS-App) — Jazzify',
    description:
      'Rechtliche Hinweise für Jazzify iOS-App-Abonnements über den App Store. Vertrieb, Zahlung, Kündigung und Erstattungen.',
  },
  entries: [
    { label: 'Anbieter', value: 'KindWords LLC (Godo Kaisha KindWords)' },
    { label: 'Verantwortliche Person', value: 'Toshio Tawa' },
    {
      label: 'Anschrift',
      value: 'Reffa Minami-Tokiwadai 101, 1-11-6 Minami-Tokiwadai, Itabashi-ku, Tokyo 174-0072, Japan',
    },
    {
      label: 'Kontakt',
      value: 'Bitte kontaktieren Sie uns per E-Mail.',
      href: 'mailto:toshiotawa@me.com',
    },
    { label: 'URL', value: 'https://de.jazzify.jp/', href: 'https://de.jazzify.jp/' },
    {
      label: 'Vertriebsweg',
      value:
        'Kostenpflichtige Pläne in der App sind Bibliothek (monatlich) und Bibliothek + Lektionen (monatlich), jeweils als automatisch verlängerndes Abo über Apple In-App Purchase im App Store. Der jährliche Bibliothek-Plan ist für Neuanmeldungen geschlossen; bestehende Jahresabonnenten können ihn fortführen oder auf monatlich wechseln. Preise und Währung richten sich nach der Anzeige im App Store zum Kaufzeitpunkt.',
    },
    {
      label: 'Kostenlose Testphase',
      value:
        'Eine 7-tägige kostenlose Testphase gilt nur für berechtigte Erst-Anmeldungen für Bibliothek + Lektionen. Wer bereits ein kostenpflichtiges Abo oder eine Testphase in derselben Abo-Gruppe genutzt hat, ist nicht berechtigt. Berechtigung und Bedingungen richten sich nach der Entscheidung von Apple und der Anzeige im App Store.',
    },
    {
      label: 'Zahlungsmethode',
      value: 'Abrechnung über die in Ihrer Apple-ID hinterlegte Zahlungsmethode gemäß den Bedingungen von Apple.',
    },
    {
      label: 'Kündigung und Verwaltung',
      value:
        'Sie verwalten oder kündigen Ihr Abo in den Apple Account- oder App Store-Abonnementeinstellungen. Das Löschen der App kündigt das Abo nicht.',
    },
    {
      label: 'Erstattungen',
      value:
        'Erstattungsberechtigung und Verfahren richten sich nach den Richtlinien von Apple. Wir können Erstattungen nicht direkt vornehmen.',
    },
    {
      label: 'Bereitstellung',
      value: 'Der Zugang wird in der App unmittelbar nach Aktivierung des Kaufs freigeschaltet (auch während einer Testphase).',
    },
    {
      label: 'Systemvoraussetzungen',
      value: 'Kompatibles Apple-OS und -Gerät mit installierter App sowie stabile Internetverbindung.',
    },
    {
      label: 'Besondere Bedingungen',
      value:
        'Minderjährige dürfen den Dienst nur mit Einwilligung der Erziehungsberechtigten nutzen. Nutzer außerhalb Japans müssen geltendes lokales Recht beachten.',
    },
  ],
  supplementalEntries: [],
};

const WEB_TOKUSHOHO_DE: TokushohoPageCopy = {
  pageTitle: 'Rechtliche Hinweise (Specified Commercial Transactions Act) — Web',
  subtitle:
    'Hinweis: Im Zweifel sind die japanische bzw. englische Originalfassung rechtlich maßgeblich. Gilt für Abonnements über die Jazzify-Website per Stripe oder Lemon Squeezy.',
  supplementalHeading: 'Weitere Informationen',
  backButtonLabel: '← Zurück',
  backButtonAria: 'Zur vorherigen Seite zurückkehren',
  seo: {
    title: 'Rechtliche Hinweise (Web) — Jazzify',
    description:
      'Rechtliche Hinweise für Jazzify Web-Abonnements (Stripe / Lemon Squeezy). Anbieterangaben, Preise, Zahlung, Kündigung und Bereitstellung.',
  },
  entries: [
    { label: 'Anbieter', value: 'KindWords LLC (Godo Kaisha KindWords)' },
    { label: 'Verantwortliche Person', value: 'Toshio Tawa' },
    {
      label: 'Anschrift',
      value: 'Reffa Minami-Tokiwadai 101, 1-11-6 Minami-Tokiwadai, Itabashi-ku, Tokyo 174-0072, Japan',
    },
    {
      label: 'Kontakt',
      value: 'Bitte kontaktieren Sie uns per E-Mail.',
      href: 'mailto:toshiotawa@me.com',
    },
    { label: 'URL', value: 'https://de.jazzify.jp/', href: 'https://de.jazzify.jp/' },
    {
      label: 'Preis',
      value:
        'Bibliothek: ¥2,980/Monat (inkl. Steuer) oder $12.99/Monat. Bibliothek + Lektionen: ¥5,980/Monat (inkl. Steuer) (bestehende monatliche Stripe Bibliothek-Mitglieder können sofort gegen anteilige Berechnung upgraden). Die Abrechnungswährung richtet sich nach Ihrer Kontoregion. Jahrespläne (¥34,800/Jahr oder $99.99/Jahr) sind für Neuanmeldungen geschlossen. Neuanmeldungen sind in Japan nur für Bibliothek + Lektionen und außerhalb Japans nur für Bibliothek möglich.',
    },
    {
      label: 'Zusätzliche Kosten',
      value: 'Internetverbindungskosten und eventuelle Zahlungsgebühren trägt der Kunde.',
    },
    {
      label: 'Zahlungsmethode',
      value: 'Kreditkarte und weitere Zahlungsmethoden über wiederkehrende Abrechnung bei Stripe oder Lemon Squeezy.',
    },
    {
      label: 'Zahlungszeitpunkt',
      value:
        'Einzelne Bibliothek-Abos werden am Anmeldetag berechnet und monatlich verlängert. Upgrades von Stripe Bibliothek auf Bibliothek + Lektionen werden sofort anteilig berechnet. Berechtigte Erst-Anmeldungen für Bibliothek + Lektionen über ein Free-Konto erhalten eine 7-tägige kostenlose Testphase; bei Kündigung vor Ablauf fällt keine Gebühr an.',
    },
    {
      label: 'Bereitstellung',
      value: 'Der Zugang wird Ihrem Konto unmittelbar nach der Anmeldung bereitgestellt (auch während einer Testphase).',
    },
    {
      label: 'Rückgabe und Erstattung',
      value:
        'Aufgrund der Natur digitaler Inhalte sind bereits gezahlte Beträge grundsätzlich nicht erstattungsfähig, soweit nicht gesetzlich vorgeschrieben.',
    },
    {
      label: 'Kündigung',
      value:
        'Bitte kündigen Sie vor dem nächsten Verlängerungsdatum über die in Ihrem Konto beschriebenen Schritte. Bis zum Ende des bezahlten Zeitraums bleibt der Zugang erhalten.',
    },
    {
      label: 'Systemvoraussetzungen',
      value:
        'Aktuelle Version von Google Chrome, Microsoft Edge oder Safari auf PC/Tablet sowie eine stabile Internetverbindung.',
    },
    {
      label: 'Besondere Bedingungen',
      value:
        'Minderjährige dürfen den Dienst nur mit Einwilligung der Erziehungsberechtigten nutzen. Nutzer außerhalb Japans müssen geltendes lokales Recht beachten.',
    },
  ],
  supplementalEntries: [
    {
      label: 'Support',
      value: 'Support leisten wir in der Regel per E-Mail. Die Antwortzeit kann je nach Anfrage variieren.',
    },
  ],
};

const IOS_TOKUSHOHO_FR: TokushohoPageCopy = {
  pageTitle: 'Mentions légales (Specified Commercial Transactions Act) — App iOS',
  subtitle:
    'Note : en cas de divergence, les versions originales japonaise ou anglaise font juridiquement foi. Informations relatives aux abonnements App Store (achats intégrés).',
  supplementalHeading: 'Informations complémentaires',
  backButtonLabel: '← Retour',
  backButtonAria: 'Revenir à la page précédente',
  seo: {
    title: 'Mentions légales (app iOS) — Jazzify',
    description: 'Mentions légales pour les abonnements iOS Jazzify via l’App Store.',
  },
  entries: [
    { label: 'Éditeur', value: 'KindWords LLC (Godo Kaisha KindWords)' },
    { label: 'Responsable', value: 'Toshio Tawa' },
    {
      label: 'Adresse',
      value: 'Reffa Minami-Tokiwadai 101, 1-11-6 Minami-Tokiwadai, Itabashi-ku, Tokyo 174-0072, Japon',
    },
    { label: 'Contact', value: 'Veuillez nous contacter par e-mail.', href: 'mailto:toshiotawa@me.com' },
    { label: 'URL', value: 'https://fr.jazzify.jp/', href: 'https://fr.jazzify.jp/' },
    {
      label: 'Offres et paiement',
      value: 'Bibliothèque (mensuel) et Bibliothèque + Leçons (mensuel) via Apple In-App Purchase. Les prix et devises suivent l’affichage de l’App Store. La gestion et la résiliation se font dans vos réglages Apple Account ; supprimer l’app ne résilie pas l’abonnement.',
    },
    {
      label: 'Essai gratuit',
      value: '7 jours gratuits uniquement pour la première souscription éligible à Bibliothèque + Leçons, selon les règles d’Apple.',
    },
    {
      label: 'Remboursements',
      value: 'Soumis exclusivement à la politique d’Apple.',
    },
  ],
  supplementalEntries: [],
};

const IOS_TOKUSHOHO_KO: TokushohoPageCopy = {
  pageTitle: '법적 고지 (Specified Commercial Transactions Act) — iOS 앱',
  subtitle:
    '참고: 해석상 차이가 있으면 일본어 또는 영어 원본이 법적으로 우선합니다. App Store 구독(인앱 결제) 관련 정보입니다.',
  supplementalHeading: 'Informations complémentaires',
  backButtonLabel: '← Retour',
  backButtonAria: 'Revenir à la page précédente',
  seo: {
    title: 'Mentions légales (app iOS) — Jazzify',
    description: 'Mentions légales pour les abonnements iOS Jazzify via l’App Store.',
  },
  entries: [
    { label: 'Éditeur', value: 'KindWords LLC (Godo Kaisha KindWords)' },
    { label: 'Responsable', value: 'Toshio Tawa' },
    {
      label: 'Adresse',
      value: 'Reffa Minami-Tokiwadai 101, 1-11-6 Minami-Tokiwadai, Itabashi-ku, Tokyo 174-0072, Japon',
    },
    { label: '문의', value: 'Veuillez nous contacter par e-mail.', href: 'mailto:toshiotawa@me.com' },
    { label: 'URL', value: 'https://ko.jazzify.jp/', href: 'https://ko.jazzify.jp/' },
    {
      label: '요금 및 결제',
      value: '라이브러리(월간) 및 라이브러리 + 레슨(월간)은 Apple 인앱 결제로 이용합니다. 가격·통화는 App Store 표시를 따릅니다. 관리·해지는 Apple 계정 설정에서 하며, 앱 삭제만으로는 구독이 해지되지 않습니다.',
    },
    {
      label: '무료 체험',
      value: '라이브러리 + 레슨 첫 가입 중 Apple 규칙상 자격이 되는 경우에만 7일 무료 체험이 적용됩니다.',
    },
    {
      label: '환불',
      value: 'Apple 정책에만 따릅니다.',
    },
  ],
  supplementalEntries: [],
};

const WEB_TOKUSHOHO_FR: TokushohoPageCopy = {
  pageTitle: 'Mentions légales (Specified Commercial Transactions Act) — Web',
  subtitle:
    'Note : en cas de divergence, les versions originales japonaise ou anglaise font juridiquement foi. S’applique aux abonnements Web via Stripe ou Lemon Squeezy.',
  supplementalHeading: 'Informations complémentaires',
  backButtonLabel: '← Retour',
  backButtonAria: 'Revenir à la page précédente',
  seo: {
    title: 'Mentions légales (Web) — Jazzify',
    description: 'Mentions légales pour les abonnements Web Jazzify (Stripe / Lemon Squeezy).',
  },
  entries: [
    { label: 'Éditeur', value: 'KindWords LLC (Godo Kaisha KindWords)' },
    { label: 'Responsable', value: 'Toshio Tawa' },
    {
      label: 'Adresse',
      value: 'Reffa Minami-Tokiwadai 101, 1-11-6 Minami-Tokiwadai, Itabashi-ku, Tokyo 174-0072, Japon',
    },
    { label: 'Contact', value: 'Veuillez nous contacter par e-mail.', href: 'mailto:toshiotawa@me.com' },
    { label: 'URL', value: 'https://fr.jazzify.jp/', href: 'https://fr.jazzify.jp/' },
    {
      label: 'Tarifs',
      value: 'Bibliothèque : ¥2,980/mois ou $12.99/mois. Bibliothèque + Leçons : ¥5,980/mois (selon la devise du compte). Plans annuels fermés aux nouvelles inscriptions. Les nouvelles souscriptions sont limitées à Bibliothèque + Leçons au Japon et à Bibliothèque hors du Japon.',
    },
    {
      label: 'Paiement',
      value: 'Carte bancaire et autres moyens via Stripe ou Lemon Squeezy (renouvellement automatique). Essai gratuit de 7 jours réservé aux nouvelles souscriptions Bibliothèque + Leçons depuis Free.',
    },
    {
      label: 'Résiliation et remboursements',
      value: 'Résiliation avant la prochaine échéance depuis votre compte. Sauf obligation légale, les sommes déjà versées ne sont pas remboursables.',
    },
    {
      label: 'Configuration requise',
      value: 'Version récente de Google Chrome, Microsoft Edge ou Safari sur PC/tablette et connexion Internet stable.',
    },
  ],
  supplementalEntries: [
    { label: 'Support', value: 'Principalement par e-mail. Le délai de réponse peut varier selon la demande.' },
  ],
};

const WEB_TOKUSHOHO_ZH_HANT: TokushohoPageCopy = {
  pageTitle: '法定揭露事項（Specified Commercial Transactions Act）— Web',
  subtitle:
    '備註：若解釋上有差異，以日文或英文原文為法律效力準據。適用於透過 Stripe 或 Lemon Squeezy 的網頁訂閱。',
  supplementalHeading: '補充說明',
  backButtonLabel: '← 返回',
  backButtonAria: '返回上一頁',
  seo: {
    title: '法定揭露事項（Web）— Jazzify',
    description: 'Jazzify 網頁訂閱（Stripe / Lemon Squeezy）相關法定揭露事項。',
  },
  entries: [
    { label: '營運者', value: 'KindWords LLC (Godo Kaisha KindWords)' },
    { label: '負責人', value: 'Toshio Tawa' },
    {
      label: '地址',
      value: 'Reffa Minami-Tokiwadai 101, 1-11-6 Minami-Tokiwadai, Itabashi-ku, Tokyo 174-0072, Japan',
    },
    { label: '聯絡', value: '請透過電子郵件聯絡我們。', href: 'mailto:toshiotawa@me.com' },
    { label: 'URL', value: 'https://zh-hant.jazzify.jp/', href: 'https://zh-hant.jazzify.jp/' },
    {
      label: '價格',
      value: '資料庫：¥2,980/月或 $12.99/月。資料庫＋課程：¥5,980/月（依帳戶幣別）。年度方案已停止新訂閱。新訂閱在日本僅限資料庫＋課程方案，在日本以外地區僅限資料庫方案。',
    },
    {
      label: '付款',
      value: '透過 Stripe 或 Lemon Squeezy 以信用卡等方式付款（自動續訂）。從 Free 首次訂閱資料庫＋課程 可享 7 天免費試用。',
    },
    {
      label: '取消與退款',
      value: '可於帳戶中在下次扣款前取消。除法律規定外，已付款項目不另退款。',
    },
    {
      label: '系統需求',
      value: 'PC/平板需使用最新版 Google Chrome、Microsoft Edge 或 Safari，並具穩定網路連線。',
    },
  ],
  supplementalEntries: [
    { label: '支援', value: '主要以電子郵件支援；回覆時間可能因詢問量而異。' },
  ],
};

const IOS_TOKUSHOHO_ZH_HANT: TokushohoPageCopy = {
  pageTitle: '法定揭露事項（Specified Commercial Transactions Act）— iOS App',
  subtitle:
    '備註：若解釋上有差異，以日文或英文原文為法律效力準據。適用於 App Store 應用程式內購買訂閱。',
  supplementalHeading: '補充說明',
  backButtonLabel: '← 返回',
  backButtonAria: '返回上一頁',
  seo: {
    title: '法定揭露事項（iOS App）— Jazzify',
    description: 'Jazzify iOS App 透過 App Store 的訂閱相關法定揭露事項。',
  },
  entries: [
    { label: '營運者', value: 'KindWords LLC (Godo Kaisha KindWords)' },
    { label: '負責人', value: 'Toshio Tawa' },
    { label: '聯絡', value: '請透過電子郵件聯絡我們。', href: 'mailto:toshiotawa@me.com' },
    { label: 'URL', value: 'https://zh-hant.jazzify.jp/', href: 'https://zh-hant.jazzify.jp/' },
    {
      label: '價格與付款',
      value: '資料庫（月付）與資料庫＋課程（月付）透過 Apple 應用程式內購買。價格與幣別以 App Store 顯示為準。刪除 App 不會自動取消訂閱。',
    },
    {
      label: '免費試用',
      value: '符合 Apple 規則之資料庫＋課程 首次訂閱可享 7 天免費試用。',
    },
    {
      label: '退款',
      value: '僅依 Apple 政策辦理。',
    },
  ],
  supplementalEntries: [],
};

const WEB_TOKUSHOHO_KO: TokushohoPageCopy = {
  pageTitle: '법적 고지 (Specified Commercial Transactions Act) — Web',
  subtitle:
    '참고: 해석상 차이가 있으면 일본어 또는 영어 원본이 법적으로 우선합니다. Stripe 또는 Lemon Squeezy를 통한 웹 구독에 적용됩니다.',
  supplementalHeading: '추가 정보',
  backButtonLabel: '← 뒤로',
  backButtonAria: '이전 페이지로 돌아가기',
  seo: {
    title: '법적 고지 (Web) — Jazzify',
    description: 'Jazzify 웹 구독(Stripe / Lemon Squeezy) 관련 법적 고지입니다.',
  },
  entries: [
    { label: '운영자', value: 'KindWords LLC (Godo Kaisha KindWords)' },
    { label: '대표', value: 'Toshio Tawa' },
    {
      label: '주소',
      value: 'Reffa Minami-Tokiwadai 101, 1-11-6 Minami-Tokiwadai, Itabashi-ku, Tokyo 174-0072, Japan',
    },
    { label: '문의', value: '이메일로 문의해 주세요.', href: 'mailto:toshiotawa@me.com' },
    { label: 'URL', value: 'https://ko.jazzify.jp/', href: 'https://ko.jazzify.jp/' },
    {
      label: '요금',
      value: '라이브러리: ¥2,980/월 또는 $12.99/월. 라이브러리 + 레슨: ¥5,980/월(계정 통화 기준). 연간 플랜은 신규 가입 종료. 신규 가입은 일본에서는 라이브러리 + 레슨, 일본 외 지역에서는 라이브러리만 가능합니다.',
    },
    {
      label: '해지 및 환불',
      value: '계정에서 다음 결제일 전에 해지할 수 있습니다. 법적 의무가 없는 한 이미 결제된 금액은 환불되지 않습니다.',
    },
    {
      label: '시스템 요구 사항',
      value: 'PC/태블릿에서 최신 Google Chrome, Microsoft Edge 또는 Safari와 안정적인 인터넷 연결.',
    },
  ],
  supplementalEntries: [
    { label: '지원', value: '주로 이메일로 지원합니다. 응답 시간은 문의량에 따라 달라질 수 있습니다.' },
  ],
};

const WEB_TOKUSHOHO_IT: TokushohoPageCopy = {
  pageTitle: 'Mentions légales (Specified Commercial Transactions Act) — Web',
  subtitle:
    'Note : en cas de divergence, les versions originales japonaise ou anglaise font juridiquement foi. S’applique aux abonnements Web via Stripe ou Lemon Squeezy.',
  supplementalHeading: 'Informations complémentaires',
  backButtonLabel: '← Retour',
  backButtonAria: 'Revenir à la page précédente',
  seo: {
    title: 'Mentions légales (Web) — Jazzify',
    description: 'Mentions légales pour les abonnements Web Jazzify (Stripe / Lemon Squeezy).',
  },
  entries: [
    { label: 'Éditeur', value: 'KindWords LLC (Godo Kaisha KindWords)' },
    { label: 'Responsable', value: 'Toshio Tawa' },
    {
      label: 'Adresse',
      value: 'Reffa Minami-Tokiwadai 101, 1-11-6 Minami-Tokiwadai, Itabashi-ku, Tokyo 174-0072, Japon',
    },
    { label: 'Contact', value: 'Veuillez nous contacter par e-mail.', href: 'mailto:toshiotawa@me.com' },
    { label: 'URL', value: 'https://it.jazzify.jp/', href: 'https://it.jazzify.jp/' },
    {
      label: 'Tarifs',
      value: 'Libreria : ¥2,980/mois ou $12.99/mois. Libreria + Lezioni : ¥5,980/mois (selon la devise du compte). Plans annuels fermés aux nouvelles inscriptions. Le nuove iscrizioni sono limitate a Libreria + Lezioni in Giappone e a Libreria fuori dal Giappone.',
    },
    {
      label: 'Paiement',
      value: 'Carte bancaire et autres moyens via Stripe ou Lemon Squeezy (renouvellement automatique). Essai gratuit de 7 jours réservé aux nouvelles souscriptions Libreria + Lezioni depuis Free.',
    },
    {
      label: 'Résiliation et remboursements',
      value: 'Résiliation avant la prochaine échéance depuis votre compte. Sauf obligation légale, les sommes déjà versées ne sont pas remboursables.',
    },
    {
      label: 'Configuration requise',
      value: 'Version récente de Google Chrome, Microsoft Edge ou Safari sur PC/tablette et connexion Internet stable.',
    },
  ],
  supplementalEntries: [
    { label: 'Support', value: 'Principalement par e-mail. Le délai de réponse peut varier selon la demande.' },
  ],
};

const IOS_TOKUSHOHO_IT: TokushohoPageCopy = {
  pageTitle: 'Mentions légales (Specified Commercial Transactions Act) — App iOS',
  subtitle:
    'Note : en cas de divergence, les versions originales japonaise ou anglaise font juridiquement foi. Informations relatives aux abonnements App Store (achats intégrés).',
  supplementalHeading: 'Informations complémentaires',
  backButtonLabel: '← Retour',
  backButtonAria: 'Revenir à la page précédente',
  seo: {
    title: 'Mentions légales (app iOS) — Jazzify',
    description: 'Mentions légales pour les abonnements iOS Jazzify via l’App Store.',
  },
  entries: [
    { label: 'Éditeur', value: 'KindWords LLC (Godo Kaisha KindWords)' },
    { label: 'Responsable', value: 'Toshio Tawa' },
    {
      label: 'Adresse',
      value: 'Reffa Minami-Tokiwadai 101, 1-11-6 Minami-Tokiwadai, Itabashi-ku, Tokyo 174-0072, Japon',
    },
    { label: 'Contact', value: 'Veuillez nous contacter par e-mail.', href: 'mailto:toshiotawa@me.com' },
    { label: 'URL', value: 'https://it.jazzify.jp/', href: 'https://it.jazzify.jp/' },
    {
      label: 'Offres et paiement',
      value: 'Libreria (mensuel) et Libreria + Lezioni (mensuel) via Apple In-App Purchase. Les prix et devises suivent l’affichage de l’App Store. La gestion et la résiliation se font dans vos réglages Apple Account ; supprimer l’app ne résilie pas l’abonnement.',
    },
    {
      label: 'Essai gratuit',
      value: '7 jours gratuits uniquement pour la première souscription éligible à Libreria + Lezioni, selon les règles d’Apple.',
    },
    {
      label: 'Remboursements',
      value: 'Soumis exclusivement à la politique d’Apple.',
    },
  ],
  supplementalEntries: [],
};

const WEB_TOKUSHOHO_ES: TokushohoPageCopy = {
  pageTitle: 'Aviso legal (Specified Commercial Transactions Act) — Web',
  subtitle:
    'Nota: si hay diferencias, prevalecen los originales en japonés o inglés. Aplica a suscripciones web vía Stripe o Lemon Squeezy.',
  supplementalHeading: 'Información adicional',
  backButtonLabel: '← Volver',
  backButtonAria: 'Volver a la página anterior',
  seo: {
    title: 'Aviso legal (Web) — Jazzify',
    description: 'Aviso legal para suscripciones web Jazzify (Stripe / Lemon Squeezy).',
  },
  entries: [
    { label: 'Operador', value: 'KindWords LLC (Godo Kaisha KindWords)' },
    { label: 'Representante', value: 'Toshio Tawa' },
    {
      label: 'Dirección',
      value: 'Reffa Minami-Tokiwadai 101, 1-11-6 Minami-Tokiwadai, Itabashi-ku, Tokyo 174-0072, Japón',
    },
    { label: 'Contacto', value: 'Contáctanos por correo electrónico.', href: 'mailto:toshiotawa@me.com' },
    { label: 'URL', value: 'https://es.jazzify.jp/', href: 'https://es.jazzify.jp/' },
    {
      label: 'Precios',
      value: 'Biblioteca: ¥2,980/mes o $12.99/mes. Biblioteca + Lecciones: ¥5,980/mes (según moneda de la cuenta). Planes anuales cerrados a nuevas altas. Las nuevas altas se limitan a Biblioteca + Lecciones en Japón y a Biblioteca fuera de Japón.',
    },
    {
      label: 'Pago',
      value: 'Tarjeta y otros medios vía Stripe o Lemon Squeezy (renovación automática). Prueba gratis de 7 días solo para nuevas altas a Biblioteca + Lecciones desde Free.',
    },
    {
      label: 'Cancelación y reembolsos',
      value: 'Cancela antes del próximo cobro desde tu cuenta. Salvo obligación legal, no hay reembolsos de importes ya pagados.',
    },
    {
      label: 'Requisitos del sistema',
      value: 'Google Chrome, Microsoft Edge o Safari recientes en PC/tablet y conexión estable a Internet.',
    },
  ],
  supplementalEntries: [
    { label: 'Soporte', value: 'Principalmente por correo. El tiempo de respuesta puede variar.' },
  ],
};

const IOS_TOKUSHOHO_ES: TokushohoPageCopy = {
  pageTitle: 'Aviso legal (Specified Commercial Transactions Act) — App iOS',
  subtitle:
    'Nota: si hay diferencias, prevalecen los originales en japonés o inglés. Información sobre suscripciones App Store (compras integradas).',
  supplementalHeading: 'Información adicional',
  backButtonLabel: '← Volver',
  backButtonAria: 'Volver a la página anterior',
  seo: {
    title: 'Aviso legal (app iOS) — Jazzify',
    description: 'Aviso legal para suscripciones iOS Jazzify vía App Store.',
  },
  entries: [
    { label: 'Operador', value: 'KindWords LLC (Godo Kaisha KindWords)' },
    { label: 'Representante', value: 'Toshio Tawa' },
    {
      label: 'Dirección',
      value: 'Reffa Minami-Tokiwadai 101, 1-11-6 Minami-Tokiwadai, Itabashi-ku, Tokyo 174-0072, Japón',
    },
    { label: 'Contacto', value: 'Contáctanos por correo electrónico.', href: 'mailto:toshiotawa@me.com' },
    { label: 'URL', value: 'https://es.jazzify.jp/', href: 'https://es.jazzify.jp/' },
    {
      label: 'Ofertas y pago',
      value: 'Biblioteca (mensual) y Biblioteca + Lecciones (mensual) mediante compras integradas de Apple. Precios y moneda según App Store. Gestión y cancelación en ajustes de Apple ID; borrar la app no cancela la suscripción.',
    },
    {
      label: 'Prueba gratis',
      value: '7 días gratis solo en la primera alta elegible a Biblioteca + Lecciones según las reglas de Apple.',
    },
    {
      label: 'Reembolsos',
      value: 'Sometidos exclusivamente a la política de Apple.',
    },
  ],
  supplementalEntries: [],
};


const TOKUSHOHO_COPY: Record<TokushohoVariant, Partial<Record<TermsLocale, TokushohoPageCopy>> & { ja: TokushohoPageCopy; en: TokushohoPageCopy }> = {
  web: {
    ja: WEB_TOKUSHOHO_JA,
    en: WEB_TOKUSHOHO_EN,
    de: WEB_TOKUSHOHO_DE,
    fr: WEB_TOKUSHOHO_FR,
    ko: WEB_TOKUSHOHO_KO,
    'zh-Hant': WEB_TOKUSHOHO_ZH_HANT,
    it: WEB_TOKUSHOHO_IT,
    es: WEB_TOKUSHOHO_ES,
  },
  ios: {
    ja: IOS_TOKUSHOHO_JA,
    en: IOS_TOKUSHOHO_EN,
    de: IOS_TOKUSHOHO_DE,
    fr: IOS_TOKUSHOHO_FR,
    ko: IOS_TOKUSHOHO_KO,
    'zh-Hant': IOS_TOKUSHOHO_ZH_HANT,
    it: IOS_TOKUSHOHO_IT,
    es: IOS_TOKUSHOHO_ES,
  },
};

export const getTokushohoPageCopy = ({
  variant,
  locale,
}: {
  variant: TokushohoVariant;
  locale: TermsLocale;
}): TokushohoPageCopy => TOKUSHOHO_COPY[variant][locale] ?? TOKUSHOHO_COPY[variant].en;
