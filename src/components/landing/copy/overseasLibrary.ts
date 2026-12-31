import type { AppLocale } from '@/i18n/locales';

/** 海外ではレッスンを販売しないため、LPのレッスン案内をライブラリの案内へ差し替える。 */
interface OverseasLibraryCopy {
  readonly seoTitle: string;
  readonly heroTitleLines: string[];
  readonly summary: string;
  readonly practiceTitle: string;
  readonly pricingLead: string;
  readonly planName: string;
  readonly priceSuffix: string;
  readonly features: string[];
  readonly planCta: string;
  readonly currencyNote: string;
  readonly finalBody: string;
  readonly finalNote: string;
}

export const OVERSEAS_LIBRARY_COPY: Readonly<Record<AppLocale, OverseasLibraryCopy>> = {
  ja: {
    seoTitle: 'Jazzify | ジャズフレーズを12キーで練習',
    heroTitleLines: ['ジャズフレーズを、', '12キーで弾けるまで。'],
    summary: 'お手本を聴き、楽譜を見て、あなたの楽器で演奏。1音ずつリアルタイムで判定します。',
    practiceTitle: '聴いて、見て、12キーで練習。',
    pricingLead: '無料で試して、もっと練習したくなったらライブラリへ。',
    planName: 'ライブラリ',
    priceSuffix: '/月',
    features: ['全カテゴリのフレーズ', '12キー・4つのテンポ', '演奏の採点とハイスコア', 'Discordコミュニティ（有料プラン限定）'],
    planCta: 'ライブラリを始める',
    currencyNote: '米ドル（USD）で請求されます。',
    finalBody: 'まずは無料で、最初のフレーズを弾いてみましょう。',
    finalNote: '無料登録にクレジットカードは不要です。',
  },
  en: {
    seoTitle: 'Jazzify | Practice jazz phrases in 12 keys',
    heroTitleLines: ['Practice jazz phrases', 'in 12 keys'],
    summary: 'Listen to an example, read the score, and play it on your instrument. Every note is judged in real time.',
    practiceTitle: 'Listen, read, and play in 12 keys.',
    pricingLead: 'Try it free. Get Library when you want more to practice.',
    planName: 'Library',
    priceSuffix: '/month',
    features: ['Phrases in every category', '12 keys and 4 tempos', 'Performance scoring and high scores', 'Discord community (paid plans only)'],
    planCta: 'Start Library',
    currencyNote: 'Prices are charged in US dollars (USD).',
    finalBody: 'Play your first phrase for free.',
    finalNote: 'No credit card required for free signup.',
  },
  de: {
    seoTitle: 'Jazzify | Jazz-Phrasen in 12 Tonarten üben',
    heroTitleLines: ['Jazz-Phrasen', 'in 12 Tonarten üben'],
    summary: 'Höre das Beispiel, lies die Noten und spiele auf deinem Instrument. Jeder Ton wird in Echtzeit bewertet.',
    practiceTitle: 'Hören, lesen und in 12 Tonarten spielen.',
    pricingLead: 'Kostenlos testen. Hol dir die Bibliothek, wenn du mehr üben möchtest.',
    planName: 'Bibliothek',
    priceSuffix: '/Monat',
    features: ['Phrasen aus allen Kategorien', '12 Tonarten und 4 Tempi', 'Bewertung deines Spiels und Highscores', 'Discord-Community (bezahlte Tarife)'],
    planCta: 'Bibliothek starten',
    currencyNote: 'Die Abrechnung erfolgt in US-Dollar (USD).',
    finalBody: 'Spiele deine erste Phrase kostenlos.',
    finalNote: 'Keine Kreditkarte für die kostenlose Registrierung nötig.',
  },
  fr: {
    seoTitle: 'Jazzify | Travaillez des phrases jazz dans 12 tonalités',
    heroTitleLines: ['Travaillez vos phrases jazz', 'dans 12 tonalités'],
    summary: 'Écoutez l’exemple, lisez la partition et jouez sur votre instrument. Chaque note est évaluée en temps réel.',
    practiceTitle: 'Écoutez, lisez et jouez dans 12 tonalités.',
    pricingLead: 'Essayez gratuitement. Passez à la Bibliothèque pour travailler davantage de phrases.',
    planName: 'Bibliothèque',
    priceSuffix: '/mois',
    features: ['Phrases de toutes les catégories', '12 tonalités et 4 tempos', 'Évaluation de votre jeu et meilleurs scores', 'Communauté Discord (abonnements payants)'],
    planCta: 'Commencer la Bibliothèque',
    currencyNote: 'La facturation est effectuée en dollars américains (USD).',
    finalBody: 'Jouez votre première phrase gratuitement.',
    finalNote: 'Aucune carte bancaire requise pour l’inscription gratuite.',
  },
  es: {
    seoTitle: 'Jazzify | Practica frases de jazz en 12 tonalidades',
    heroTitleLines: ['Practica frases de jazz', 'en 12 tonalidades'],
    summary: 'Escucha el ejemplo, lee la partitura y toca con tu instrumento. Cada nota se evalúa en tiempo real.',
    practiceTitle: 'Escucha, lee y toca en 12 tonalidades.',
    pricingLead: 'Prueba gratis. Elige Biblioteca cuando quieras practicar más.',
    planName: 'Biblioteca',
    priceSuffix: '/mes',
    features: ['Frases de todas las categorías', '12 tonalidades y 4 tempos', 'Puntuación de tu interpretación y récords', 'Comunidad Discord (de pago)'],
    planCta: 'Empezar Biblioteca',
    currencyNote: 'La facturación es en dólares estadounidenses (USD).',
    finalBody: 'Toca tu primera frase gratis.',
    finalNote: 'No necesitas tarjeta para registrarte gratis.',
  },
  it: {
    seoTitle: 'Jazzify | Studia frasi jazz in 12 tonalità',
    heroTitleLines: ['Studia frasi jazz', 'in 12 tonalità'],
    summary: 'Ascolta l’esempio, leggi lo spartito e suona il tuo strumento. Ogni nota viene valutata in tempo reale.',
    practiceTitle: 'Ascolta, leggi e suona in 12 tonalità.',
    pricingLead: 'Prova gratis. Scegli Libreria quando vuoi studiare di più.',
    planName: 'Libreria',
    priceSuffix: '/mese',
    features: ['Frasi di tutte le categorie', '12 tonalità e 4 tempi', 'Valutazione dell’esecuzione e record', 'Comunità Discord (abbonamenti a pagamento)'],
    planCta: 'Attiva Libreria',
    currencyNote: 'La fatturazione avviene in dollari statunitensi (USD).',
    finalBody: 'Suona gratis la tua prima frase.',
    finalNote: 'Nessuna carta di credito richiesta per la registrazione gratuita.',
  },
  ko: {
    seoTitle: 'Jazzify | 12개 키로 연습하는 재즈 프레이즈',
    heroTitleLines: ['재즈 프레이즈를', '12개 키로 연습하세요'],
    summary: '예시를 듣고 악보를 보며 내 악기로 연주하세요. 모든 음을 실시간으로 판정합니다.',
    practiceTitle: '듣고, 보고, 12개 키로 연주하세요.',
    pricingLead: '무료로 체험하고, 더 연습하고 싶을 때 라이브러리를 이용하세요.',
    planName: '라이브러리',
    priceSuffix: '/월',
    features: ['모든 카테고리의 프레이즈', '12개 키와 4가지 템포', '연주 채점과 최고 점수', '디스코드 커뮤니티(유료 구독)'],
    planCta: '라이브러리 시작하기',
    currencyNote: '청구는 미국 달러(USD)로 이루어집니다.',
    finalBody: '첫 프레이즈를 무료로 연주해 보세요.',
    finalNote: '무료 가입에는 신용카드가 필요하지 않습니다.',
  },
  'zh-Hant': {
    seoTitle: 'Jazzify | 用 12 個調練習爵士樂句',
    heroTitleLines: ['用 12 個調', '練習爵士樂句'],
    summary: '聆聽示範、看著樂譜，用你的樂器演奏。每個音都會即時判定。',
    practiceTitle: '聆聽、讀譜，用 12 個調演奏。',
    pricingLead: '先免費體驗，想練習更多時再選擇資料庫。',
    planName: '資料庫',
    priceSuffix: '/月',
    features: ['所有分類的樂句', '12 個調與 4 種速度', '演奏評分與最高分', 'Discord 社群（付費會員）'],
    planCta: '開始使用資料庫',
    currencyNote: '結帳幣別為美元（USD）。',
    finalBody: '免費彈奏你的第一個樂句。',
    finalNote: '免費註冊免填信用卡。',
  },
};
