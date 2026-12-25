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
        'プレミアム：月額3,980円（税込） / プレミアム＋コーチング：月額9,960円（税込）（既存のStripe月額プレミアム会員からの即時アップグレード時は残期間分の差額を日割り請求）※年額プラン（34,800円（税込））は新規受付を終了しており、既存契約者のみ継続・月額プランへの変更が可能です。',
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
        'プレミアム単体および既存プレミアム会員によるコーチング追加申込は申込完了日に初回料金が課金され、以降は1か月ごとに自動更新されます。無料プラン（Free会員）からのプレミアム＋コーチング初回同時申込時は、当社所定の条件に該当する場合（過去の無料トライアル未利用等）に7日間の無料トライアル期間が付与され、トライアル終了日の翌日に初回料金が課金されます（期間中の解約で料金は発生しません）。',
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
        'Premium: ¥3,980/month (tax included) or $24.99/month. Premium + Coaching: ¥9,960/month (tax included) or $59.99/month (existing monthly Stripe Premium members can upgrade immediately with the prorated difference billed at the time of upgrade). Billing currency depends on your account region. Annual plans (¥34,800/year or $199/year) are closed to new signups; existing annual subscribers continue until cancelled or switched to monthly.',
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
        'Standalone Premium signups are billed on the date of signup and renew monthly. Upgrades from an existing monthly Stripe Premium plan to Premium + Coaching are billed immediately for the prorated difference and renew monthly. Eligible first-time Premium + Coaching signups from a Free account (who have not previously used a free trial) may receive a 7-day free trial; if you cancel before the trial ends, no charge applies. After the trial, billing starts on the next day and renews monthly.',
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
        '本アプリの有料プランは、プレミアムプラン（月額）および上位プランであるプレミアム＋コーチングプラン（月額）の2種類で、いずれもApple Inc.が運営するApp Storeを通じたアプリ内課金（In-App Purchase）の自動更新サブスクリプションにより提供されます。なお、年額プレミアムプランは新規受付を終了しており、既存の年額契約者のみ継続および月額プランへの変更が可能です。価格は利用時点のApp Store上の表示に従います。',
    },
    {
      label: '無料トライアル',
      value:
        '7日間の無料トライアルは、プレミアム＋コーチングプランを初回お申し込みの場合に限り対象となります。同一サブスクリプショングループで過去に有料プラン・無料体験を利用済みの場合は対象外となり、実際の資格判定および内容はAppleの判定ならびに利用時点のApp Store上の表示に従います。',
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
        'Paid plans in the App are the Premium Plan (monthly) and the higher-tier Premium + Coaching Plan (monthly), both sold as auto-renewing subscriptions through In-App Purchase on the App Store operated by Apple Inc. The annual Premium Plan is closed to new signups; only existing annual subscribers may continue it or switch to a monthly plan. Displayed prices and billing currency follow the App Store display at the time of purchase.',
    },
    {
      label: 'Free trial',
      value:
        'A 7-day free trial is available only for eligible first-time signups to the Premium + Coaching Plan. Users who have previously used a paid plan or free trial in the same subscription group are not eligible. Eligibility and terms follow Apple’s determination and the App Store display at the time of purchase.',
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
        'Kostenpflichtige Pläne in der App sind Premium (monatlich) und Premium + Coaching (monatlich), jeweils als automatisch verlängerndes Abo über Apple In-App Purchase im App Store. Der jährliche Premium-Plan ist für Neuanmeldungen geschlossen; bestehende Jahresabonnenten können ihn fortführen oder auf monatlich wechseln. Preise und Währung richten sich nach der Anzeige im App Store zum Kaufzeitpunkt.',
    },
    {
      label: 'Kostenlose Testphase',
      value:
        'Eine 7-tägige kostenlose Testphase gilt nur für berechtigte Erst-Anmeldungen für Premium + Coaching. Wer bereits ein kostenpflichtiges Abo oder eine Testphase in derselben Abo-Gruppe genutzt hat, ist nicht berechtigt. Berechtigung und Bedingungen richten sich nach der Entscheidung von Apple und der Anzeige im App Store.',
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
        'Premium: ¥3,980/Monat (inkl. Steuer) oder $24.99/Monat. Premium + Coaching: ¥9,960/Monat (inkl. Steuer) oder $59.99/Monat (bestehende monatliche Stripe Premium-Mitglieder können sofort gegen anteilige Berechnung upgraden). Die Abrechnungswährung richtet sich nach Ihrer Kontoregion. Jahrespläne (¥34,800/Jahr oder $199/Jahr) sind für Neuanmeldungen geschlossen.',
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
        'Einzelne Premium-Abos werden am Anmeldetag berechnet und monatlich verlängert. Upgrades von Stripe Premium auf Premium + Coaching werden sofort anteilig berechnet. Berechtigte Erst-Anmeldungen für Premium + Coaching über ein Free-Konto erhalten eine 7-tägige kostenlose Testphase; bei Kündigung vor Ablauf fällt keine Gebühr an.',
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
      value: 'Premium (mensuel) et Premium + Coaching (mensuel) via Apple In-App Purchase. Les prix et devises suivent l’affichage de l’App Store. La gestion et la résiliation se font dans vos réglages Apple Account ; supprimer l’app ne résilie pas l’abonnement.',
    },
    {
      label: 'Essai gratuit',
      value: '7 jours gratuits uniquement pour la première souscription éligible à Premium + Coaching, selon les règles d’Apple.',
    },
    {
      label: 'Remboursements',
      value: 'Soumis exclusivement à la politique d’Apple.',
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
      value: 'Premium : ¥3,980/mois ou $24.99/mois. Premium + Coaching : ¥9,960/mois ou $59.99/mois (selon la devise du compte). Plans annuels fermés aux nouvelles inscriptions.',
    },
    {
      label: 'Paiement',
      value: 'Carte bancaire et autres moyens via Stripe ou Lemon Squeezy (renouvellement automatique). Essai gratuit de 7 jours réservé aux nouvelles souscriptions Premium + Coaching depuis Free.',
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

const TOKUSHOHO_COPY: Record<TokushohoVariant, Partial<Record<TermsLocale, TokushohoPageCopy>> & { ja: TokushohoPageCopy; en: TokushohoPageCopy }> = {
  web: { ja: WEB_TOKUSHOHO_JA, en: WEB_TOKUSHOHO_EN, de: WEB_TOKUSHOHO_DE, fr: WEB_TOKUSHOHO_FR },
  ios: { ja: IOS_TOKUSHOHO_JA, en: IOS_TOKUSHOHO_EN, de: IOS_TOKUSHOHO_DE, fr: IOS_TOKUSHOHO_FR },
};

export const getTokushohoPageCopy = ({
  variant,
  locale,
}: {
  variant: TokushohoVariant;
  locale: TermsLocale;
}): TokushohoPageCopy => TOKUSHOHO_COPY[variant][locale] ?? TOKUSHOHO_COPY[variant].en;
