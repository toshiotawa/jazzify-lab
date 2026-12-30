import type { AppLocale } from '@/i18n/locales';
import { LANDING_COPY_BY_LOCALE } from '@/components/landing/copy/registry';
import {
  type AudioInterfaceCopy,
  AMS_22_EN,
  AMS_22_JA,
  EARPODS_EN,
  EARPODS_JA,
  HELP_IOS_MIDI_PATH,
  HELP_MIDI_KEYBOARD_CHOICE_PATH,
} from '@/components/landing/landingLinks';
import { normalizeCountryCode } from '@/utils/signupMetadata';
import { normalizeIsoCountryCode } from '@/utils/managedPaymentsCountries';
import { isJapanResidentCountry } from '@/utils/coachingAccess';
import {
  MARKETING_CAMPAIGN,
  formatMarketingCampaignPriceLabel,
  getMarketingCampaignDisplayCopy,
  isMarketingCampaignActive,
  type MarketingCampaignAudience,
} from '@/utils/marketingCampaign';

/**
 * 新LP（2026年版）の日英コピーを一元管理するモジュール。
 * セクションコンポーネントは getLandingCopy(shouldUseEnglishCopy()) で参照する。
 */

interface LandingNavLink {
  id: string;
  label: string;
}

interface LandingHeaderCopy {
  nav: LandingNavLink[];
  login: string;
  signup: string;
  logoAlt: string;
}

interface LandingHeroCopy {
  /** 改行位置を制御するため行単位で持つ */
  titleLines: string[];
  subtitle: string[];
  demoCta: string;
  signupCta: string;
  appStoreCta: string;
  note: string;
  videoAlt: string;
  videoBadge: string;
}

interface LandingDemoCopy {
  eyebrow: string;
  heading: string;
  sub: string[];
  startButton: string;
  finishCta: string;
  midiLabel: string;
  midiHelper: string;
  loading: string;
  exit: string;
  lazyPlaceholder: string;
}

interface LandingPromoVideoCopy {
  eyebrow: string;
  heading: string;
  sub: string[];
  videoAlt: string;
}

interface LandingTryPlayCopy {
  eyebrow: string;
  heading: string;
  body: string;
  start: string;
  imageAlt: string;
  close: string;
}

interface LandingAppPromoCopy {
  iosHeading: string;
  iosBody: string;
  macHeading: string;
  macBody: string;
  appStoreCta: string;
  appStoreAria: string;
}

interface LandingPainCopy {
  heading: string[];
  cards: string[];
  body: string[];
}

interface LandingHighlight {
  title: string;
  paragraphs: string[];
  imageAlt: string;
}

interface LandingSolutionCopy {
  highlights: LandingHighlight[];
}

export interface LandingInstrumentMethodCopy {
  /** 「MIDI接続」「マイク音声入力」などの方式ラベル */
  label: string;
  title: string;
  instruments: string[];
  accessory?: { note: string; url: string; label: string };
  audioInterface?: AudioInterfaceCopy;
  description: string;
  imageAlt: string;
}

/** 「あなたの楽器で」セクションの強調表示用コピー */
export interface LandingInstrumentInputCopy {
  eyebrow: string;
  /** 改行位置を制御するため行単位で持つ */
  headingLines: string[];
  lead: string;
  midi: LandingInstrumentMethodCopy;
  audio: LandingInstrumentMethodCopy;
  note: string;
}

interface LandingMainQuestCopy {
  heading: string;
  body: string[];
  note: string;
  imageAlt: string;
}

export interface LandingRoadmapStep {
  /** コースの章番号。目的別コースなど章に紐づかない段は null */
  blockNumber: number | null;
  chapter: string;
  title: string;
  description: string;
}

interface LandingRoadmapCopy {
  eyebrow: string;
  heading: string;
  body: string[];
  steps: LandingRoadmapStep[];
  freeBadge: string;
  note: string;
}

interface LandingBeforeAfterCopy {
  heading: string;
  beforeLabel: string;
  beforeItems: string[];
  afterLabel: string;
  afterItems: string[];
}

interface LandingCourseItem {
  title: string;
  description: string;
}

export interface LandingYouTubeVideoCopy {
  heading: string;
  caption: string;
  thumbnailAlt: string;
  playLabel: string;
  iframeTitle: string;
}

interface LandingCoursesCopy {
  heading: string;
  body: string[];
  items: LandingCourseItem[];
  imageAlt: string;
  /** 日本語LPのみ。英語版には該当する動画がないため未定義 */
  sixNoteScaleVideo?: LandingYouTubeVideoCopy;
}

export interface LandingModeItem {
  title: string;
  tagline: string;
  description: string[];
  imageAlt: string;
}

export interface LandingViralTweetCopy {
  translationText?: string;
}

export interface LandingChordRunVideoCopy {
  heading: string;
  caption: string;
  thumbnailAlt: string;
  playLabel: string;
  iframeTitle: string;
}

interface LandingModesCopy {
  eyebrow: string;
  heading: string;
  chordRun: LandingModeItem;
  survival: LandingModeItem;
  battle: LandingModeItem;
  viralTweet: LandingViralTweetCopy;
  /** 日本語LPのみ。英語版には該当する動画がないため未定義 */
  chordRunVideo?: LandingChordRunVideoCopy;
}

interface LandingPlatformCard {
  title: string;
  description: string;
  linkTo?: string;
  linkLabel?: string;
}

interface LandingPlatformsCopy {
  heading: string;
  body: string[];
  cards: LandingPlatformCard[];
  appStoreCta: string;
  webCta: string;
}

interface LandingRequirementsCopy {
  heading: string;
  choiceLinkLabel: string;
  body: string[];
  badges: string[];
}

interface LandingDeveloperCopy {
  heading: string;
  body: string[];
  stats: string[];
  name: string;
  role: string;
  photoAlt: string;
}

interface LandingPricingHighlight {
  text: string;
  jpyAmount: number | null;
}

export interface LandingPricingPlan {
  name: string;
  price: string;
  jpyAmount: number | null;
  priceSuffix: string;
  badge: string | null;
  highlights: LandingPricingHighlight[];
  features: string[];
  cta: string;
}

interface LandingPricingCopy {
  eyebrow: string;
  heading: string;
  lead: string;
  freeIntro: string[];
  free: LandingPricingPlan;
  coachingBundle: LandingPricingPlan;
  premiumNote: string;
  notes: string[];
}

export interface LandingCampaignCopy {
  eyebrow: string;
  title: string;
  body: string;
  cta: string;
}

export interface LandingCommunityCopy {
  eyebrow: string;
  heading: string;
  lead: string;
  body: string[];
  communities: string[];
  imageAlt: string;
  cta: string;
  note: string;
}

interface LandingFitCopy {
  heading: string;
  forYouHeading: string;
  forYouItems: string[];
  notForYouHeading: string;
  notForYouItems: string[];
}

interface LandingFaqInlineLink {
  to: string;
  label: string;
  suffix?: string;
}

interface LandingFaqItem {
  question: string;
  answer: string[];
  inlineLink?: LandingFaqInlineLink;
}

interface LandingFaqCopy {
  heading: string;
  items: LandingFaqItem[];
}

interface LandingFinalCtaCopy {
  heading: string;
  body: string[];
  cta: string;
  note: string;
}

interface LandingFooterCopy {
  blurb: string;
  serviceHeading: string;
  signupLink: string;
  loginLink: string;
  supportHeading: string;
  followHeading: string;
  faqLink: string;
  iosMidiLink: string;
  midiChoiceLink: string;
  contactLink: string;
  termsLink: string;
  privacyLink: string;
  tokushohoLink: string;
  appStoreAria: string;
  xAria: string;
  instagramAria: string;
  youtubeAria: string;
}

interface LandingSeoCopy {
  title: string;
  description: string;
}

export interface LandingCopy {
  seo: LandingSeoCopy;
  header: LandingHeaderCopy;
  hero: LandingHeroCopy;
  /** Present only while the limited-time marketing campaign is active for this audience. */
  campaign: LandingCampaignCopy | null;
  promoVideo: LandingPromoVideoCopy;
  tryPlay: LandingTryPlayCopy;
  appPromo: LandingAppPromoCopy;
  demo: LandingDemoCopy;
  pain: LandingPainCopy;
  solution: LandingSolutionCopy;
  instrumentInput: LandingInstrumentInputCopy;
  mainQuest: LandingMainQuestCopy;
  roadmap: LandingRoadmapCopy;
  beforeAfter: LandingBeforeAfterCopy;
  courses: LandingCoursesCopy;
  modes: LandingModesCopy;
  community: LandingCommunityCopy;
  platforms: LandingPlatformsCopy;
  requirements: LandingRequirementsCopy;
  developer: LandingDeveloperCopy;
  pricing: LandingPricingCopy;
  fit: LandingFitCopy;
  faq: LandingFaqCopy;
  finalCta: LandingFinalCtaCopy;
  footer: LandingFooterCopy;
}

const NAV_JA: LandingNavLink[] = [
  { id: 'community', label: 'コミュニティ' },
  { id: 'pricing', label: '料金' },
  { id: 'faq', label: 'FAQ' },
];

const NAV_EN: LandingNavLink[] = [
  { id: 'community', label: 'Community' },
  { id: 'pricing', label: 'Pricing' },
  { id: 'faq', label: 'FAQ' },
];

const COMMUNITY_JA: LandingCommunityCopy = {
  eyebrow: 'COMMUNITY',
  heading: '仲間と練習を共有して、続けやすく。',
  lead: 'Discordコミュニティは有料プラン限定です。練習報告や練習日記を、同じ目標の仲間とシェアできます。',
  body: [
    '一人で続けるのが難しいときも、仲間の練習や日記が見えると続きやすくなります。',
  ],
  communities: [],
  imageAlt: '有料プラン限定のDiscordコミュニティで練習日記や練習報告を共有するイメージ',
  cta: '有料プランでコミュニティに参加する',
  note: 'Discordコミュニティはプレミアム以上の有料プラン会員限定です。無料プランでは参加できません。',
};

const COMMUNITY_EN: LandingCommunityCopy = {
  eyebrow: 'COMMUNITY',
  heading: 'Share practice with friends and keep going.',
  lead: 'The Discord community is for paid-plan members only. Share practice reports and diaries with people working toward the same goals.',
  body: [
    'Seeing how others practice makes it easier to stay consistent.',
  ],
  communities: [],
  imageAlt: 'Illustration of the paid-plan Discord community for sharing practice diaries and reports',
  cta: 'Join the community with a paid plan',
  note: 'The Discord community is limited to Premium and Coaching plan members. It is not included in Free.',
};

const PREMIUM_MONTHLY_PRICE = { domestic: '¥2,980', overseas: '$19.99' };

const COPY_JA: LandingCopy = {
  seo: {
    title: 'Jazzify | 毎日のジャズコーチング',
    description: '初回アンケートをもとに14日間の練習プランを作成。毎日の練習プランとメッセージサポート、講師のフィードバックで、ジャズの練習を続けられます。',
  },
  header: { nav: NAV_JA, login: 'ログイン', signup: '会員登録', logoAlt: 'Jazzify ロゴ' },
  hero: {
    titleLines: ['独学にも、', 'コーチがいていい。'],
    subtitle: ['毎日のジャズコーチングで、今日の課題がわかる。あなたの楽器でゲームに挑戦。つまずいたら、メッセージで相談できます。'],
    demoCta: '体験する', signupCta: '新規登録', appStoreCta: 'App Store',
    note: '無料登録はクレジットカード不要 / 画面鍵盤またはMIDIキーボードで体験',
    videoAlt: 'Jazzify バトルモードのプレイ映像', videoBadge: '演奏をリアルタイムで判定',
  },
  campaign: null,
  community: COMMUNITY_JA,
  promoVideo: {
    eyebrow: 'PROMO VIDEO',
    heading: 'Jazzifyの世界を、18秒で。',
    sub: [
      '自分の楽器でジャズを学ぶ様子を、音声付きでご覧ください。',
    ],
    videoAlt: 'Jazzify 宣伝動画',
  },
  tryPlay: {
    eyebrow: 'TRY PLAY',
    heading: 'まずは遊んでみよう',
    body: 'ドとソだけで、ジャズの返事。1分で体験できます。',
    start: '遊んでみる',
    imageAlt: 'ドとソでジャズの練習',
    close: '閉じる',
  },
  demo: {
    eyebrow: 'DEMO PLAY',
    heading: '説明を読む前に、1分だけ弾いてみよう。',
    sub: [
      'このページ内で、サバイバルモードのチュートリアルを実際に体験できます。',
      '画面の鍵盤でも、MIDIキーボードでもプレイできます。',
    ],
    startButton: 'デモプレイを始める',
    finishCta: '無料で始める',
    midiLabel: 'MIDIキーボードを使う（任意）',
    midiHelper: '未接続でも、画面の鍵盤をタップ・クリックして体験できます。',
    loading: 'デモを読み込み中...',
    exit: '終了',
    lazyPlaceholder: 'この位置までスクロールするとデモを読み込みます。',
  },
  pain: {
    heading: ['理論は分かる。', 'でも、手が動かない。'],
    cards: [
      'コードは知っているのに、曲の中で使えない。',
      'レッスン動画は見るが、次に何を練習すればいいか分からない。',
      'アドリブになると、手が止まってしまう。',
      'スケールの反復だけでは、音楽を弾いている実感がない。',
    ],
    body: [],
  },
  solution: {
    highlights: [
      {
        title: 'ジャズの練習、今日何をすればいいかがわかる。',
        paragraphs: ['初回アンケートをもとに、14日間のプランと、今日やる課題をつくります。'],
        imageAlt: '14日間の練習プランの例',
      },
      {
        title: 'それを、ゲームで。',
        paragraphs: ['課題は、実際のゲームをプレイして進めます。'],
        imageAlt: 'コードランのプレイ画面',
      },
      {
        title: 'あなたの楽器で。',
        paragraphs: ['マイク音声入力で、サックスやギターなど音程のある楽器を使えます。'],
        imageAlt: '聴いたフレーズを弾き返すプレイ画面',
      },
    ],
  },
  instrumentInput: {
    eyebrow: 'YOUR INSTRUMENT',
    headingLines: ['あなたの楽器で、', 'そのまま練習できる。'],
    lead:
      'ピアノ・キーボードはMIDI接続で、ギター・ベース・サックス・管楽器・声などはマイクの音声入力で。弾いた音・出した音をリアルタイムに判定します。',
    midi: {
      label: 'MIDI接続',
      title: 'ピアノ・キーボード',
      instruments: ['ピアノ', '電子ピアノ', 'MIDIキーボード'],
      description:
        'MIDIキーボードや電子ピアノをつなぐと、弾いた鍵盤をそのまま正確に判定します。',
      imageAlt: 'iPhoneとMIDIキーボードをUSB-Cケーブルで接続した図',
    },
    audio: {
      label: 'マイク音声入力',
      title: 'ギター・管楽器・声など',
      instruments: ['ギター', 'ベース', 'サックス', 'トランペットなどの管楽器', '声'],
      description:
        'スマホやPCのマイクで演奏した音をリアルタイムに判定します。',
      accessory: EARPODS_JA,
      audioInterface: AMS_22_JA,
      imageAlt: 'アコースティックギターと、マイク付きの有線イヤホンをUSB-CでつないだiPhone',
    },
    note: 'どちらの入力でも、同じコース・同じゲームで練習できます。',
  },
  mainQuest: {
    heading: '最初の到達点：Cブルースを通して演奏する。',
    body: [
      '練習プランに沿って進めます。',
      '日数の約束はしません。次に何を練習すればいいかは、常に画面が示します。',
    ],
    note: '最初のゴールは、Cブルースを1曲とおして演奏すること。',
    imageAlt: 'コースのチャプター画面',
  },
  roadmap: {
    eyebrow: 'FIRST GOAL',
    heading: 'Cブルースまでの道筋',
    body: [],
    steps: [
      {
        blockNumber: 1,
        chapter: 'ステップ1',
        title: '1〜2音でアドリブする',
        description: '少ない音から、伴奏の上で自分のフレーズを試します。',
      },
      {
        blockNumber: 2,
        chapter: 'ステップ2',
        title: '必要なコードを押さえる',
        description: 'ブルースで使うコードを、考えずに出せるまで練習します。',
      },
      {
        blockNumber: 3,
        chapter: 'ステップ3',
        title: 'リズムに乗る',
        description: '伴奏に合わせて、手を止めずに弾き続けます。',
      },
      {
        blockNumber: 4,
        chapter: 'ステップ4',
        title: 'ブルース進行を追う',
        description: 'フォームに沿って、コードとフレーズをつなげます。',
      },
      {
        blockNumber: 5,
        chapter: 'ステップ5',
        title: '最初から最後まで通して演奏する',
        description: 'テーマ→アドリブ→テーマで、Cブルースを1曲演奏します。',
      },
      {
        blockNumber: null,
        chapter: 'その先',
        title: '目的別コースで伸ばす',
        description: '両手ヴォイシング、耳コピ、コードラン、6音スケールなど、テーマごとに力を伸ばせます。',
      },
    ],
    freeBadge: '無料',
    note: '',
  },
  beforeAfter: {
    heading: '練習の仕方が変わると、演奏が変わる。',
    beforeLabel: 'Before',
    beforeItems: [
      '今日やる課題が決まっていない',
      '練習しても、正しく弾けているか判断できない',
      '覚えた音を伴奏の中で試す場面がない',
      'クリアした練習が、演奏技術として積み上がらない',
    ],
    afterLabel: 'After',
    afterItems: [
      '今日やる課題が決まっている',
      '音を弾くと、その場で判定される',
      '覚えた音を伴奏の中で試せる',
      'クリアした課題が、自分の演奏技術として積み上がる',
    ],
  },
  courses: {
    heading: '学べる内容',
    body: [
      '目的に合わせたコースで練習できます。',
    ],
    items: [
      {
        title: 'コード基礎',
        description: 'ジャズで使うコードを、反射的に押さえられるまで鍛えます。',
      },
      {
        title: 'リズムとタイム',
        description: '伴奏に乗り、手を止めずに弾き続ける力を身につけます。',
      },
      {
        title: '耳コピ',
        description: '聴こえた音やフレーズを鍵盤で弾き返し、耳と手をつなぎます。',
      },
      {
        title: 'アドリブ',
        description: '限られた音から始めて、自分のフレーズを作る力を育てます。',
      },
      {
        title: '6音スケール',
        description: '使える音を6音に絞り、精密演奏とペアアドリブでフレーズを止めずに弾く力を育てます。',
      },
      {
        title: '両手ヴォイシング',
        description: '両手で響きのあるコードを弾く。伴奏やソロピアノに必要なヴォイシングを身につけます。',
      },
    ],
    imageAlt: '目的別コースのクエストマップ画面',
    sixNoteScaleVideo: {
      heading: '6音スケールを、動画で見る',
      caption:
        '「ビバップ初心者から“自由”を奪ったら、フレーズが止まらなくなった」— ジャズ沼ラジオで、6音に絞ると手が動きやすくなる感覚を試している回です。',
      thumbnailAlt: '6音スケールのプレイ動画サムネイル',
      playLabel: '動画を再生する',
      iframeTitle: 'ビバップ初心者から「自由」を奪ったら、フレーズが止まらなくなった',
    },
  },
  modes: {
    eyebrow: 'HOW IT WORKS',
    heading: '同じ練習を、ゲームとして続ける。',
    chordRun: {
      title: 'コードラン',
      tagline: 'コードを弾いて、走る・跳ぶ。',
      description: [
        'コードフォームを、ゲーム感覚で反復練習します。',
      ],
      imageAlt: 'コードランモードのプレイ画面',
    },
    survival: {
      title: 'サバイバル',
      tagline: '正しい音で戦い、生き残る。',
      description: [
        '正しい音やコードを弾いて、制限時間を生き残ります。',
      ],
      imageAlt: 'サバイバルモードのプレイ画面',
    },
    battle: {
      title: 'バトル',
      tagline: '聴いて、弾き返す。',
      description: [
        '聴こえたフレーズを鍵盤で弾き返し、耳と手を鍛えます。',
      ],
      imageAlt: 'バトルモードのプレイ画面',
    },
    viralTweet: {},
    chordRunVideo: {
      heading: 'コードランを、動画で見る',
      caption:
        '「苦行のコード練習が遊びに変わる？」— ジャズ沼ラジオで、コードランを実際にプレイしている回です。',
      thumbnailAlt: 'コードランのプレイ動画サムネイル',
      playLabel: '動画を再生する',
      iframeTitle: '苦行のコード練習が遊びに変わる？新感覚のジャズ習得法を試してみた',
    },
  },
  appPromo: {
    iosHeading: 'iPhone / iPadアプリでも使えます',
    iosBody: '同じアカウントで、コースと進行状況を続けられます。マイクやMIDIキーボードで演奏できます。',
    macHeading: 'Macアプリでも使えます',
    macBody: 'Apple M1以降でmacOS 13以降のMacなら、同じApp Storeからアプリを入れられます。同じアカウントで進行状況を続けられます。',
    appStoreCta: 'App Storeでダウンロード',
    appStoreAria: 'App StoreでJazzifyをダウンロード',
  },
  platforms: {
    heading: '始めるのに必要なもの',
    body: [
      'JazzifyはWebブラウザとiPhone/iPadアプリで使えます。同じアカウントで、コースや進行状況を続けられます。',
    ],
    cards: [
      {
        title: 'Webで使う',
        description:
          'PC / Mac のブラウザで、マイクやMIDIキーボードを使って練習できます。',
      },
      {
        title: 'iPhone / iPadで使う',
        description:
          'App Storeからダウンロード。マイクやMIDIキーボードで練習できます。同じアカウントで、コースや進行状況を続けられます。',
        linkTo: HELP_IOS_MIDI_PATH,
        linkLabel: '接続方法を見る →',
      },
      {
        title: 'まずは画面鍵盤で体験',
        description:
          'MIDIキーボードがなくても、一部課題は画面上の鍵盤で試せます。',
      },
    ],
    appStoreCta: 'App Storeでダウンロード',
    webCta: '無料で始める',
  },
  requirements: {
    heading: '練習に使う機材',
    choiceLinkLabel: 'MIDIキーボードの選び方を見る →',
    body: [
      'マイク入力では、伴奏やお手本の誤認識を防ぐため、一部の課題でイヤホンが必要です。',
      'MIDI入力では、49鍵以上のMIDIキーボードや電子ピアノを推奨しています。',
      'まず試してみたい場合は、画面上の鍵盤でも一部の課題を体験できます。',
    ],
    badges: ['推奨：49鍵以上', '対応：MIDIキーボード / 電子ピアノ', '画面鍵盤で一部体験OK'],
  },
  developer: {
    heading: '現役ジャズピアニストが、実際のレッスン経験をもとに開発。',
    body: [
      'Jazzifyは、ジャズピアニスト・講師として500名以上を指導してきた永吉俊雄が開発しています。',
      '多くの学習者を見てきて感じたのは、才能よりも先に、練習方法でつまずいている人が多いということでした。何を弾けばいいか分からない。できているか判断できない。単調な練習が続かない。',
      'Jazzifyは、そうしたつまずきを減らし、一人でも鍵盤に向かえる環境を作るために生まれました。',
    ],
    stats: ['指導経験 500名以上', '現役ジャズピアニスト / 講師'],
    name: '永吉 俊雄',
    role: 'Jazzify 開発者 / ジャズピアニスト',
    photoAlt: '開発者 ジャズクラブでの演奏風景',
  },
  pricing: {
    eyebrow: 'PRICING',
    heading: '料金',
    lead: '無料で試して、必要になったらコーチングへ。',
    freeIntro: [
      '無料登録後、MIDIキーボードを接続し、Jazzifyの基本的な練習を体験できます。',
      'クレジットカード登録は不要です。',
    ],
    free: {
      name: 'フリー',
      price: '¥0',
      jpyAmount: null,
      priceSuffix: '',
      badge: null,
      highlights: [],
      features: ['基本体験（コース第1章）', 'MIDIキーボードの接続確認', '画面鍵盤での一部体験'],
      cta: '無料で始める',
    },
    coachingBundle: {
      name: 'プレミアム＋コーチング',
      price: '¥5,980',
      jpyAmount: 5980,
      priceSuffix: '/月（税込）',
      badge: 'Free初回限定・7日間無料',
      highlights: [
        { text: 'Free会員からの初回申込限定で7日間無料トライアル付き', jpyAmount: null },
      ],
      features: [
        'Premiumの全機能（全コース・全モード）',
        'Discordコミュニティ（有料プラン限定）',
        '14日間の個別練習プラン',
        '専用スライド教材',
        'コーチとの進捗共有・メッセージ',
      ],
      cta: '初回7日間無料で始める',
    },
    premiumNote: `プレミアム単体は月額${PREMIUM_MONTHLY_PRICE.domestic}（税込）です。`,
    notes: [],
  },
  fit: {
    heading: '向いている人・向いていない人',
    forYouHeading: 'Jazzifyが向いている人',
    forYouItems: [
      '鍵盤の位置はおおまかに分かる',
      'コード記号から弾いたり、アドリブしたい',
      'MIDI対応のキーボードまたは電子ピアノを持っている（または購入予定）',
      '長い動画より、弾きながら学ぶ方が合う',
    ],
    notForYouHeading: 'Jazzifyが向いていない人',
    notForYouItems: [
      'クラシックのテクニックを一から学びたい',
      '鍵盤の位置をゼロから覚える必要がある',
      'MIDI非対応の生ピアノしかない',
    ],
  },
  faq: {
    heading: 'よくある質問',
    items: [
      {
        question: '音声入力はすべての楽器でできますか？',
        answer: [
          'はい。',
          '音量が小さいものや、ピッチが不安定なものは、誤認識されることがあります。',
        ],
      },
      {
        question: '音声入力に、特別なマイクは必要ですか？',
        answer: [
          'スマホやPCの内蔵マイクで始められます。',
          '一部の課題では、スピーカーから流れる伴奏やお手本を演奏と誤認識しないよう、イヤホンが必要です。',
          'USB-C端子のあるiPhoneでは、マイク付きの有線イヤホン「Apple EarPods（USB-C）」が使えます。',
          '出力端子のあるギターやベースを直接つないだり、外部マイクを使ったりする場合は、ZOOM AMS-22などのオーディオインターフェースが便利です。',
        ],
      },
      {
        question: '音がうまく認識されません。',
        answer: [
          '演奏していないのに音が検出される場合は、イヤホンで伴奏を聴いてください。',
          'ギターやベースの音を拾いにくい場合は、使用中のマイクを楽器に近づけてください。EarPodsのマイクはケーブルのリモコン部分にあります。',
        ],
      },
      {
        question: '楽譜が読めなくても使えますか？',
        answer: [
          '使えます。',
          '鍵盤表示や音を使った課題も多く、すべての練習で楽譜を読む必要はありません。必要な場面では、少しずつ楽譜にも慣れられるようになっています。',
        ],
      },
      {
        question: 'iPhone/iPadでMIDIを使えますか？',
        answer: [
          'はい。iPhone・iPadでは、JazzifyのiOSアプリからUSB経由でMIDIキーボードを接続できます。',
          '接続方法や対応機材の詳細は、サポートページ「',
        ],
        inlineLink: {
          to: HELP_IOS_MIDI_PATH,
          label: 'iPhone/iPadでMIDIを使う',
          suffix: '」をご覧ください。',
        },
      },
      {
        question: '無料で自動課金されますか？',
        answer: [
          '無料範囲の利用に、クレジットカード登録は必要ありません。',
          '有料プランを自分で申し込まない限り、料金は発生しません。',
        ],
      },
      {
        question: 'Discordコミュニティには誰が参加できますか？',
        answer: [
          'Discordコミュニティは有料プラン（プレミアム、またはプレミアム＋コーチング）の会員限定です。',
          '無料プランでは参加できません。参加はアプリ内の有料会員向け連携から行います。',
        ],
      },
      {
        question: 'WebとiOSで同じアカウントを使えますか？',
        answer: [
          'はい。同じアカウントでWebとiOSのどちらからもログインできます。コースや進行状況も引き継がれます。',
          'ただし、課金はWeb（Checkout）とiOS（App Store）のどちらか一方のみです。一方で購読中は、もう一方から新たに課金することはできません。',
        ],
      },
      {
        question: 'ジャズ経験者にも役立ちますか？',
        answer: [
          'コードフォーム、耳コピ、フレーズ、リズムなどをゲーム形式で反復したい人には役立ちます。',
          '現時点では、上級理論教材よりも、初心者から中級者の演奏基礎を重視しています。',
        ],
      },
    ],
  },
  finalCta: {
    heading: '今日の練習から、始めよう。',
    body: ['あなたの目標に合わせた14日間のプランで、一歩ずつ。'],
    cta: 'コーチングを見る',
    note: 'Premiumの全機能を含む上位プランです（Free初回は7日間無料）。',
  },
  footer: {
    blurb: 'あなたに合った練習プランで、ジャズを学ぶサービス。',
    serviceHeading: 'サービス',
    signupLink: '新規登録',
    loginLink: 'ログイン',
    supportHeading: 'サポート',
    followHeading: 'フォローする',
    faqLink: 'よくある質問',
    iosMidiLink: 'iPhone/iPadでMIDIを使う',
    midiChoiceLink: 'MIDIキーボードの選び方',
    contactLink: 'お問い合わせ',
    termsLink: '利用規約',
    privacyLink: 'プライバシーポリシー',
    tokushohoLink: '特定商取引法に基づく表記',
    appStoreAria: 'App StoreでJazzifyをダウンロード',
    xAria: 'Jazzify公式X（@jazz_ad_lib）',
    instagramAria: '開発者Instagram（@toshio_jazzpiano）',
    youtubeAria: 'YouTube「ジャズ沼ラジオ」（@jazzswampradio）',
  },
};

const COPY_EN: LandingCopy = {
  seo: {
    title: 'Jazzify | Daily jazz coaching at your own pace',
    description: 'Get a 14-day jazz practice plan and daily tasks based on your questionnaire, with daily message replies along the way.',
  },
  header: { nav: NAV_EN, login: 'Log in', signup: 'Sign up', logoAlt: 'Jazzify logo' },
  hero: {
    titleLines: ['Daily jazz coaching', 'at your own pace'],
    subtitle: ['Play today’s challenge on your instrument. Get a personal 14-day plan and ask questions by message as you practice.'],
    demoCta: 'Try it', signupCta: 'Sign up', appStoreCta: 'App Store',
    note: 'No credit card required for free signup / Use on-screen keys or connect a MIDI keyboard',
    videoAlt: 'Jazzify Battle mode gameplay video', videoBadge: 'Your playing judged in real time',
  },
  campaign: null,
  community: COMMUNITY_EN,
  promoVideo: {
    eyebrow: 'PROMO VIDEO',
    heading: 'See Jazzify in 14 seconds.',
    sub: [
      'Watch how practice with your instrument feels like a game — with sound.',
    ],
    videoAlt: 'Jazzify promotional video',
  },
  tryPlay: {
    eyebrow: 'TRY PLAY',
    heading: 'Try it first',
    body: 'Answer in jazz with just Do and Sol. It takes one minute.',
    start: 'Play',
    imageAlt: 'Practice jazz with Do and Sol',
    close: 'Close',
  },
  demo: {
    eyebrow: 'DEMO PLAY',
    heading: 'Before you read anything, play for one minute.',
    sub: [
      'Try the Survival mode tutorial right here on this page.',
      'Play with the on-screen keyboard or your MIDI keyboard.',
    ],
    startButton: 'Start the demo',
    finishCta: 'Start for free',
    midiLabel: 'Use a MIDI keyboard (optional)',
    midiHelper: 'No device? You can tap or click the on-screen keys.',
    loading: 'Loading demo...',
    exit: 'Exit',
    lazyPlaceholder: 'The demo loads when you scroll here.',
  },
  pain: {
    heading: ['You understand the theory.', 'But your hands still don\u2019t know what to play.'],
    cards: [
      'You know some chords, but cannot use them in a song.',
      'You watch lessons, but do not know what to practice next.',
      'When improvisation starts, your hands freeze.',
      'Repeating scales does not feel like making music.',
    ],
    body: [],
  },
  solution: {
    highlights: [
      {
        title: 'Know what to practice today.',
        paragraphs: ['Your questionnaire shapes a 14-day plan and today’s tasks.'],
        imageAlt: 'Example of a 14-day practice plan',
      },
      {
        title: 'Do it in the game.',
        paragraphs: ['You practice by playing the game.'],
        imageAlt: 'Chord Run gameplay',
      },
      {
        title: 'On your instrument.',
        paragraphs: ['Use microphone input with pitched instruments such as saxophone and guitar.'],
        imageAlt: 'Gameplay where you play back a phrase you heard',
      },
    ],
  },
  instrumentInput: {
    eyebrow: 'YOUR INSTRUMENT',
    headingLines: ['Practice on your own instrument,', 'just as it is.'],
    lead:
      'Piano and keyboards connect over MIDI. Guitar, bass, saxophone, wind instruments, voice, and more use microphone input. Every note you play or sing is judged in real time.',
    midi: {
      label: 'MIDI connection',
      title: 'Piano & keyboards',
      instruments: ['Piano', 'Digital piano', 'MIDI keyboard'],
      description:
        'Connect a MIDI keyboard or digital piano, and the keys you play are detected accurately.',
      imageAlt: 'An iPhone connected to a MIDI keyboard with a USB-C cable',
    },
    audio: {
      label: 'Microphone input',
      title: 'Guitar, winds, voice & more',
      instruments: ['Guitar', 'Bass', 'Saxophone', 'Trumpet and other winds', 'Voice'],
      description:
        'Jazzify uses the microphone on your phone or computer to check your pitch in real time.',
      accessory: EARPODS_EN,
      audioInterface: AMS_22_EN,
      imageAlt: 'An acoustic guitar next to an iPhone connected to wired USB-C earbuds with an inline microphone',
    },
    note: 'Whichever input you use, you practice with the same courses and the same games.',
  },
  mainQuest: {
    heading: 'Your first goal: play a complete C blues.',
    body: [
      'Follow your practice plan at your own pace.',
      'We don\u2019t promise a timeline. The screen always tells you what to practice next.',
    ],
    note: 'Your first goal: play a full C blues, start to finish.',
    imageAlt: 'course chapter screen',
  },
  roadmap: {
    eyebrow: 'FIRST GOAL',
    heading: 'The path to your C blues',
    body: [],
    steps: [
      {
        blockNumber: 1,
        chapter: 'Step 1',
        title: 'Improvise with one or two notes',
        description: 'Start with a small set of notes and try your own phrases over the backing track.',
      },
      {
        blockNumber: 2,
        chapter: 'Step 2',
        title: 'Add essential chords',
        description: 'Practice until you can grab blues chords without thinking.',
      },
      {
        blockNumber: 3,
        chapter: 'Step 3',
        title: 'Lock into the rhythm',
        description: 'Stay with the groove and keep your hands moving.',
      },
      {
        blockNumber: 4,
        chapter: 'Step 4',
        title: 'Follow the blues form',
        description: 'Connect chords and phrases through the blues progression.',
      },
      {
        blockNumber: 5,
        chapter: 'Step 5',
        title: 'Play from start to finish',
        description: 'Play a full C blues: theme \u2192 improvisation \u2192 theme.',
      },
      {
        blockNumber: null,
        chapter: 'Beyond',
        title: 'Grow with goal-based courses',
        description: 'Two-hand voicings, ear training, chord runs, and more \u2014 one theme at a time.',
      },
    ],
    freeBadge: 'Free',
    note: '',
  },
  beforeAfter: {
    heading: 'Change how you practice, and your playing changes.',
    beforeLabel: 'Before',
    beforeItems: [
      "You don't know what to practice today",
      "You can't tell if you're playing correctly",
      'You have no place to try the notes you learned over a backing track',
      'Completed drills never become real playing skills',
    ],
    afterLabel: 'After',
    afterItems: [
      "Today's lesson is already decided",
      'Every note gets instant feedback',
      'You can try the notes you learned over a backing track',
      'Every cleared quest becomes part of your playing',
    ],
  },
  courses: {
    heading: 'What you can learn',
    body: [
      'Practice with courses built around specific goals.',
    ],
    items: [
      {
        title: 'Chord fundamentals',
        description: 'Drill the chord shapes jazz uses most, until you can grab them reflexively.',
      },
      {
        title: 'Rhythm and time',
        description: 'Stay with the groove and keep your hands moving over the backing track.',
      },
      {
        title: 'Ear training',
        description: 'Echo notes and short phrases on the keys, connecting your ears to your hands.',
      },
      {
        title: 'Improvisation',
        description: 'Start with a limited set of notes and grow your ability to create your own phrases.',
      },
      {
        title: 'Two-handed voicings',
        description: 'Practice rich, two-handed chords. Build the voicings you need for comping and solo piano.',
      },
    ],
    imageAlt: 'Quest map screen for focused courses',
  },
  modes: {
    eyebrow: 'HOW IT WORKS',
    heading: 'Keep practicing by playing the game.',
    chordRun: {
      title: 'Chord Run',
      tagline: 'Play chords to run and jump.',
      description: [
        'Repeat chord shapes in a game until you can play them without thinking.',
      ],
      imageAlt: 'Chord Run mode gameplay screen',
    },
    survival: {
      title: 'Survival',
      tagline: 'Play the right notes. Survive.',
      description: [
        'Play the right notes and chords to survive until time runs out.',
      ],
      imageAlt: 'Survival mode gameplay screen',
    },
    battle: {
      title: 'Battle',
      tagline: 'Listen, then play it back.',
      description: [
        'Listen to a phrase, then play it back on the keys.',
      ],
      imageAlt: 'Battle mode gameplay screen',
    },
    viralTweet: {
      translationText:
        'What if a jazz-learning game where the only way to attack is to parry? Enemy plays a phrase → you play the same notes back in time → parry success → the jazz enemy goes down. I\'m building this pretty nonsensical game.',
    },
  },
  appPromo: {
    iosHeading: 'Also available on iPhone and iPad',
    iosBody: 'Use the same account to keep your courses and progress. Play with a microphone or a MIDI keyboard.',
    macHeading: 'Also available as a Mac app',
    macBody: 'On a Mac with Apple M1 or later and macOS 13 or later, you can install the app from the same App Store page. Your progress stays on the same account.',
    appStoreCta: 'Download on the App Store',
    appStoreAria: 'Download Jazzify on the App Store',
  },
  platforms: {
    heading: 'What you need to get started',
    body: [
      'Use Jazzify in your PC browser or on the iPhone/iPad app. Pick up your courses and progress with the same account.',
    ],
    cards: [
      {
        title: 'Use on the Web',
        description:
          'Practice in a PC or Mac browser with a microphone or MIDI keyboard.',
      },
      {
        title: 'Use on iPhone / iPad',
        description:
          'Download from the App Store. Practice with a microphone or MIDI keyboard. Pick up your courses and progress with the same account.',
        linkTo: HELP_IOS_MIDI_PATH,
        linkLabel: 'See connection guide →',
      },
      {
        title: 'Try with on-screen keys',
        description:
          'No MIDI keyboard yet? Some exercises work with the on-screen keyboard.',
      },
    ],
    appStoreCta: 'Download on the App Store',
    webCta: 'Start for free',
  },
  requirements: {
    heading: 'Equipment for practice',
    choiceLinkLabel: 'Choosing a MIDI keyboard →',
    body: [
      'With microphone input, some exercises require headphones to keep the mic from picking up the backing track or demo.',
      'For MIDI input, we recommend a MIDI keyboard or digital piano with at least 49 keys.',
      'Want to try it first? You can experience some exercises with the on-screen keyboard.',
    ],
    badges: ['Recommended: 49+ keys', 'Works with: MIDI keyboards / digital pianos', 'Partial play with on-screen keys'],
  },
  developer: {
    heading: 'Built by a working jazz pianist, from real teaching experience.',
    body: [
      'Jazzify is developed by Toshio Nagayoshi, a jazz pianist and instructor who has taught more than 500 students.',
      "Watching so many learners, one thing became clear: long before talent matters, most people get stuck on how to practice. Not knowing what to play. Not knowing if they're doing it right. Not being able to sustain repetitive practice.",
      'Jazzify was born to remove those obstacles and create an environment where anyone can sit down at the keys on their own.',
    ],
    stats: ['500+ students taught', 'Working jazz pianist / instructor'],
    name: 'Toshio Nagayoshi',
    role: 'Jazzify Developer / Jazz Pianist',
    photoAlt: 'The developer performing at a jazz club',
  },
  pricing: {
    eyebrow: 'PRICING',
    heading: 'Pricing',
    lead: 'Try it free. Add coaching when you want a daily plan.',
    freeIntro: [
      'After free registration, connect your MIDI keyboard and try Jazzify\u2019s core practice experience.',
      'No credit card required.',
    ],
    free: {
      name: 'Free',
      price: '$0',
      jpyAmount: null,
      priceSuffix: '',
      badge: null,
      highlights: [],
      features: ['Core practice experience', 'MIDI keyboard connection check', 'Partial play with on-screen keys'],
      cta: 'Start for free',
    },
    coachingBundle: {
      name: 'Premium + Coaching',
      price: '$39.99',
      jpyAmount: null,
      priceSuffix: '/month',
      badge: '7-day trial · New from Free',
      highlights: [
        { text: '7-day free trial for first-time signups from Free', jpyAmount: null },
      ],
      features: [
        'All Premium features',
        'Discord community (paid plans only)',
        '14-day personal practice plan',
        'Dedicated slide lessons',
        'Progress review & coach messaging',
      ],
      cta: 'Start 7-day free trial',
    },
    premiumNote: `Premium only is ${PREMIUM_MONTHLY_PRICE.overseas}/month.`,
    notes: [
      'Prices are charged in US dollars (USD).',
    ],
  },
  fit: {
    heading: 'Is Jazzify for you?',
    forYouHeading: 'Jazzify is for you if:',
    forYouItems: [
      'You already know where the notes are.',
      'You want to improvise or play from chord symbols.',
      'You own a MIDI-compatible keyboard or digital piano.',
      'You prefer learning by playing rather than watching long videos.',
    ],
    notForYouHeading: 'Jazzify may not be for you if:',
    notForYouItems: [
      'You are looking for classical technique lessons.',
      'You need to learn basic keyboard geography from zero.',
      'You only have an acoustic piano without MIDI.',
    ],
  },
  faq: {
    heading: 'Frequently asked questions',
    items: [
      {
        question: 'Does voice input work with every instrument?',
        answer: [
          'Yes.',
          'Quiet instruments, or ones with an unstable pitch, may be recognized incorrectly.',
        ],
      },
      {
        question: 'Do I need a special microphone for voice input?',
        answer: [
          'You can start with the built-in mic on your phone or computer.',
          'Some exercises require headphones so Jazzify won’t mistake the backing track or demo for your playing.',
          'For an iPhone with USB-C, one option is Apple EarPods (USB-C) with an inline mic.',
          'An audio interface such as the ZOOM AMS-22 lets you connect a guitar or bass with an output jack or use an external microphone.',
        ],
      },
      {
        question: "My sound isn't recognized well.",
        answer: [
          'If Jazzify detects notes when you aren’t playing, listen to the backing track through headphones.',
          'If your guitar or bass is hard to hear, move the active mic closer to the instrument. On EarPods, the mic is in the remote on the cable.',
        ],
      },
      {
        question: "I can't read sheet music. Is that a problem?",
        answer: [
          'Not at all.',
          'Many exercises use keyboard displays and sound, so you don\u2019t need to read notation for everything. Where it helps, you\u2019ll get comfortable with notation gradually.',
        ],
      },
      {
        question: 'Can I use MIDI on iPhone / iPad?',
        answer: [
          'Yes. On iPhone and iPad, you can connect a MIDI keyboard via USB through the Jazzify iOS app.',
          'For setup steps and compatible gear, see our support page: ',
        ],
        inlineLink: {
          to: HELP_IOS_MIDI_PATH,
          label: 'MIDI on iPhone / iPad',
          suffix: '.',
        },
      },
      {
        question: 'Will I be charged automatically on the free plan?',
        answer: [
          'No credit card is required for the free tier.',
          'You will never be charged unless you sign up for a paid plan yourself.',
        ],
      },
      {
        question: 'Who can join the Discord community?',
        answer: [
          'The Discord community is limited to paid-plan members (Premium, or Premium + Coaching).',
          'It is not included in Free. Members join through the in-app paid-member link flow.',
        ],
      },
      {
        question: 'Can I use the same account on Web and iOS?',
        answer: [
          'Yes. You can log in with the same account on Web and iOS. Your courses and progress carry over.',
          'However, billing is exclusive to one platform. If you subscribe on Web, you cannot start a new subscription on iOS (and vice versa).',
        ],
      },
      {
        question: 'Is Jazzify useful for experienced jazz players?',
        answer: [
          'If you want game-style repetition for chord shapes, ear training, phrases, and rhythm, yes.',
          'For now, Jazzify focuses on beginner-to-intermediate playing fundamentals rather than advanced theory material.',
        ],
      },
    ],
  },
  finalCta: {
    heading: 'Start with today’s practice.',
    body: ['Take the next step with a 14-day plan shaped around your goals.'],
    cta: 'Explore coaching',
    note: 'Coaching is a separate subscription for paid Premium members.',
  },
  footer: {
    blurb: 'Learn jazz with a practice plan shaped around your goals.',
    serviceHeading: 'Service',
    signupLink: 'Sign up',
    loginLink: 'Log in',
    supportHeading: 'Support',
    followHeading: 'Follow',
    faqLink: 'FAQ',
    iosMidiLink: 'MIDI on iPhone / iPad',
    midiChoiceLink: 'Choosing a MIDI keyboard',
    contactLink: 'Contact',
    termsLink: 'Terms of Service',
    privacyLink: 'Privacy Policy',
    tokushohoLink: 'Legal Notice',
    appStoreAria: 'Download Jazzify on the App Store',
    xAria: 'Jazzify on X (@jazz_ad_lib)',
    instagramAria: 'Developer Instagram (@toshio_jazzpiano)',
    youtubeAria: 'YouTube: Jazz Swamp Radio (@jazzswampradio)',
  },
};

interface CoachingRegionLines {
  seo: string;
  solution: string;
}

const JA_JAPAN_COACHING: CoachingRegionLines = {
  seo: '初回アンケートをもとに14日間の練習プランを作成。毎日の練習プランとメッセージサポート、講師のフィードバックで、ジャズの練習を続けられます。',
  solution: 'メッセージの返信は1日1回をめどに行い、講師が14日ごとにフィードバックして次の目標を設定します。',
};

const JA_OVERSEAS_COACHING: CoachingRegionLines = {
  seo: '初回アンケートをもとに14日間の練習プランを作成。毎日の練習プランとメッセージサポートで、ジャズの練習を続けられます。',
  solution: 'メッセージの返信は1日1回をめどに行い、練習プランを導きます。',
};

const EN_JAPAN_COACHING: CoachingRegionLines = {
  seo: 'Get a 14-day jazz practice plan and daily tasks based on your questionnaire, with daily message replies and instructor feedback every 14 days.',
  solution: 'Messages are answered roughly once a day. An instructor gives feedback and sets the next goal every 14 days.',
};

const EN_OVERSEAS_COACHING: CoachingRegionLines = {
  seo: 'Get a 14-day jazz practice plan and daily tasks based on your questionnaire, with daily message replies along the way.',
  solution: 'Daily message replies support your practice as you work through each block.',
};

export interface LandingCopyOptions {
  inJapan?: boolean;
  /** Target UI locale (falls back to `en` for unlocalized locales). */
  locale?: AppLocale;
  /** Override "now" for campaign auto-hide tests. */
  nowMs?: number;
  /** A missing geo lookup must not inherit the coaching copy's hostname fallback. */
  geoCountry?: string | null;
  /** Explicit override for both promotional and regular prices. */
  campaignAudience?: MarketingCampaignAudience;
}

/** 国が分かるときは居住地、未取得のときは公開ホストで日本向け文面を決める。言語では決めない。 */
export const resolveLandingInJapan = (
  geoCountry: string | null | undefined,
  hostname: string,
): boolean => {
  const trimmed = geoCountry?.trim() ?? '';
  if (trimmed !== '') {
    return isJapanResidentCountry(trimmed);
  }
  return hostname === 'jazzify.jp' || hostname === 'www.jazzify.jp';
};

const applyCoachingRegion = (copy: LandingCopy, lines: CoachingRegionLines): LandingCopy => ({
  ...copy,
  seo: { ...copy.seo, description: lines.seo },
  solution: {
    highlights: copy.solution.highlights.map((item, index) => (
      index === 0
        ? { ...item, paragraphs: [item.paragraphs[0] ?? '', lines.solution] }
        : item
    )),
  },
});

const resolvePricingAudience = (options: LandingCopyOptions): MarketingCampaignAudience | null => {
  if (options.campaignAudience) return options.campaignAudience;
  if ('geoCountry' in options) {
    const country = normalizeCountryCode(normalizeIsoCountryCode(options.geoCountry));
    if (!country) return null;
    return country === 'JP' ? 'domestic' : 'overseas';
  }
  if (options.inJapan === undefined) return null;
  return options.inJapan ? 'domestic' : 'overseas';
};

const regionalPricing = (
  pricing: LandingPricingCopy,
  audience: MarketingCampaignAudience | null,
  locale: AppLocale,
): LandingPricingCopy => {
  if (!audience) {
    return {
      ...pricing,
      free: { ...pricing.free, price: '0' },
      coachingBundle: { ...pricing.coachingBundle, price: '—', priceSuffix: '', jpyAmount: null },
      premiumNote: '',
      notes: [],
    };
  }

  const domestic = audience === 'domestic';
  if (domestic && locale === 'ja') return pricing;
  // The translated packs embed a USD amount. Keep the localized sentence, but
  // source the actual price from the same table for both markets.
  const premiumPrice = PREMIUM_MONTHLY_PRICE[audience];
  const premiumNote = locale === 'ja'
    ? `プレミアム単体は月額${premiumPrice}です。`
    : pricing.premiumNote.replace(/\$\d+(?:[.,]\d+)?/, () => premiumPrice);
  if (!domestic && locale !== 'ja') return { ...pricing, premiumNote };
  const regional = domestic ? COPY_JA.pricing : COPY_EN.pricing;
  return {
    ...pricing,
    free: { ...pricing.free, price: regional.free.price },
    coachingBundle: {
      ...pricing.coachingBundle,
      price: regional.coachingBundle.price,
      jpyAmount: regional.coachingBundle.jpyAmount,
      priceSuffix: domestic ? pricing.coachingBundle.priceSuffix : '/月',
    },
    premiumNote,
    notes: domestic ? [] : ['米ドル（USD）で請求されます。'],
  };
};

const applyMarketingCampaign = (
  copy: LandingCopy,
  english: boolean,
  audience: MarketingCampaignAudience,
  nowMs: number,
  locale?: AppLocale,
): LandingCopy => {
  if (!isMarketingCampaignActive(audience, nowMs)) {
    return { ...copy, campaign: null };
  }

  // Locale-aware: de/fr/ko/zh-Hant/it/es get their own campaign copy; ja/en unchanged.
  const campaignTexts = getMarketingCampaignDisplayCopy(audience, english, locale);
  const priceLabel = formatMarketingCampaignPriceLabel(audience, english, locale);

  return {
    ...copy,
    campaign: {
      eyebrow: campaignTexts.bannerEyebrow,
      title: campaignTexts.bannerTitle,
      body: campaignTexts.bannerBody,
      cta: campaignTexts.bannerCta,
    },
    pricing: {
      ...copy.pricing,
      lead: `${copy.pricing.lead} ${campaignTexts.pricingLeadAddon}`,
      coachingBundle: {
        ...copy.pricing.coachingBundle,
        price: priceLabel,
        jpyAmount: audience === 'domestic' ? MARKETING_CAMPAIGN.priceJpy : null,
        priceSuffix: campaignTexts.campaignPriceSuffix,
        badge: campaignTexts.pricingBadge,
        highlights: [
          {
            text: campaignTexts.pricingDeadlineHighlight,
            jpyAmount: null,
          },
          {
            text: campaignTexts.pricingHighlight,
            jpyAmount: audience === 'domestic' ? MARKETING_CAMPAIGN.priceJpy : null,
          },
          {
            text: campaignTexts.thenRegular.replace(
              '{regular}',
              `${copy.pricing.coachingBundle.price}${copy.pricing.coachingBundle.priceSuffix}`,
            ),
            jpyAmount: copy.pricing.coachingBundle.jpyAmount,
          },
        ],
        cta: campaignTexts.startCta,
      },
    },
  };
};

export const getLandingCopy = (english: boolean, options?: LandingCopyOptions): LandingCopy => {
  const effectiveLocale: AppLocale = options?.locale ?? (english ? 'en' : 'ja');
  const isNonJa = effectiveLocale !== 'ja';
  const localizedPack = LANDING_COPY_BY_LOCALE[effectiveLocale];
  const base = localizedPack?.copy ?? (isNonJa ? COPY_EN : COPY_JA);
  const lines = localizedPack
    ? (options?.inJapan === true ? localizedPack.japanCoaching : localizedPack.overseasCoaching)
    : isNonJa
      ? (options?.inJapan === true ? EN_JAPAN_COACHING : EN_OVERSEAS_COACHING)
      : (options?.inJapan === true ? JA_JAPAN_COACHING : JA_OVERSEAS_COACHING);
  const audience = resolvePricingAudience(options ?? {});
  const pricing = regionalPricing(base.pricing, audience, effectiveLocale);
  const withCoaching = applyCoachingRegion({ ...base, pricing }, lines);
  if (!audience) return withCoaching;
  return applyMarketingCampaign(
    withCoaching,
    isNonJa,
    audience,
    options?.nowMs ?? Date.now(),
    effectiveLocale,
  );
};
