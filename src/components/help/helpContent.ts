import type { AppLocale } from '@/i18n/locales';

export type HelpLocale = AppLocale;

export interface HelpAmazonSearchLink {
  keyword: string;
  linkLabel: string;
}

export interface HelpConnectionExampleCopy {
  heading: string;
  imageAlt: string;
  diagram: string;
  amazonLinks?: HelpAmazonSearchLink[];
}

export interface HelpIosMidiCopy {
  pageTitle: string;
  helmetTitle: string;
  seoDescription: string;
  backButtonLabel: string;
  backButtonAria: string;
  intro: string;
  usbcHeading: string;
  usbcBody: string;
  usbcExamples: HelpConnectionExampleCopy[];
  usbcClosing: string;
  lightningHeading: string;
  lightningBody: string;
  lightningExamples: HelpConnectionExampleCopy[];
  tipsHeading: string;
  tips: string[];
  midiChoiceLinkPrefix: string;
  midiChoiceLinkLabel: string;
  midiChoiceLinkSuffix: string;
  contactLinkLabel: string;
}

export interface HelpKeyboardModelCopy {
  badge: string;
  title: string;
  imageAlt: string;
  body: string;
  amazonSearch: HelpAmazonSearchLink;
}

export interface HelpMidiKeyboardChoiceCopy {
  pageTitle: string;
  helmetTitle: string;
  seoDescription: string;
  backButtonLabel: string;
  backButtonAria: string;
  conclusionHeading: string;
  conclusionLead: string;
  conclusionSmallKeyboard: string;
  conclusionFullSize: string;
  conclusionSummaryLabel: string;
  conclusionSummary: string;
  sizeHeading: string;
  sizeTable: string;
  sizeNote: string;
  modelsHeading: string;
  modelsIntro: string;
  models: HelpKeyboardModelCopy[];
  disclaimerHeading: string;
  disclaimerBody: string;
  disclaimerNote: string;
  iosMidiCrossLinkPrefix: string;
  iosMidiCrossLinkLabel: string;
  iosMidiCrossLinkSuffix: string;
}

const AMAZON_SEARCH_BASE: Partial<Record<HelpLocale, string>> & { ja: string; en: string } = {
  ja: 'https://www.amazon.co.jp/s',
  en: 'https://www.amazon.com/s',
  de: 'https://www.amazon.de/s',
  fr: 'https://www.amazon.fr/s',
  ko: 'https://www.amazon.com/s',
  'zh-Hant': 'https://www.amazon.com/s',
  it: 'https://www.amazon.it/s',
  es: 'https://www.amazon.es/s',
};

export const buildAmazonSearchUrl = (locale: HelpLocale, keyword: string): string => {
  const params = new URLSearchParams({ k: keyword });
  const base = AMAZON_SEARCH_BASE[locale] ?? AMAZON_SEARCH_BASE.en;
  return `${base}?${params.toString()}`;
};

const HELP_IOS_MIDI_JA: HelpIosMidiCopy = {
  pageTitle: 'iPhone/iPad での MIDI 機器利用について',
  helmetTitle: 'iPhone/iPad での MIDI 接続 — Jazzify',
  seoDescription:
    'iPhone/iPadでMIDIキーボードをJazzifyに接続する方法。USB Type-C端子・Lightning端子それぞれの接続手順と注意点を解説します。',
  backButtonLabel: '← 戻る',
  backButtonAria: '前のページに戻る',
  intro:
    'MIDIキーボード（電子ピアノ）をiPhone/iPadに接続すると、より本格的な演奏練習が可能になります。ここでは接続方法を説明します。',
  usbcHeading: 'USB Type-C端子のiPhone / iPadの場合',
  usbcBody:
    'USB Type-C端子のiPhone/iPadでは、カメラアダプタなしで直接接続できる場合があります。iPhoneの場合、USB Type-Cは iPhone 15 以降です。',
  usbcExamples: [
    {
      heading: 'iPhone — パターン1（Type-C → Type-Bケーブル）',
      imageAlt: 'USB Type-C端子のiPhoneとMIDIキーボードの直接接続例',
      diagram: 'iPhone ― ケーブル（Type-C ↔ Type-B） ― MIDIキーボード',
      amazonLinks: [
        { keyword: 'USB Type-C Type-B ケーブル', linkLabel: 'Amazonで探す' },
      ],
    },
    {
      heading: 'iPhone — パターン2（Type-A → Type-Bケーブル + ハブ）',
      imageAlt: 'USB Type-C端子のiPhoneとType-Cハブ経由のMIDIキーボード接続例',
      diagram: 'iPhone ― TypeCハブ ― ケーブル（Type-A ↔ Type-B） ― MIDIキーボード',
      amazonLinks: [
        { keyword: 'USB Type-C ハブ', linkLabel: 'Type-CハブをAmazonで探す' },
        { keyword: 'USB Type-A Type-B ケーブル', linkLabel: 'Type-A ↔ Type-BケーブルをAmazonで探す' },
      ],
    },
    {
      heading: 'iPad — パターン1（Type-C → Type-Bケーブル）',
      imageAlt: 'USB Type-C端子のiPadとMIDIキーボードの直接接続例',
      diagram: 'iPad ― ケーブル（Type-C ↔ Type-B） ― MIDIキーボード',
      amazonLinks: [
        { keyword: 'USB Type-C Type-B ケーブル', linkLabel: 'Amazonで探す' },
      ],
    },
    {
      heading: 'iPad — パターン2（Type-A → Type-Bケーブル + ハブ）',
      imageAlt: 'USB Type-C端子のiPadとType-Cハブ経由のMIDIキーボード接続例',
      diagram: 'iPad ― TypeCハブ ― ケーブル（Type-A ↔ Type-B） ― MIDIキーボード',
      amazonLinks: [
        { keyword: 'USB Type-C ハブ', linkLabel: 'Type-CハブをAmazonで探す' },
        { keyword: 'USB Type-A Type-B ケーブル', linkLabel: 'Type-A ↔ Type-BケーブルをAmazonで探す' },
      ],
    },
  ],
  usbcClosing: 'お使いのMIDIキーボードの端子に合わせて、適切なケーブルを選んでください。',
  lightningHeading: 'Lightning端子のiPhone / iPadの場合',
  lightningBody:
    'Lightning端子のiPhone/iPadでは、Apple純正の「Lightning - USBカメラアダプタ」が必要です。iPhoneの場合、Lightningは iPhone 14 以前です。以下の順番で接続してください。',
  lightningExamples: [
    {
      heading: 'iPhone（Lightning端子）',
      imageAlt: 'Lightning端子のiPhoneとMIDIキーボードの接続例',
      diagram: 'iPhone ― カメラアダプタ ― ケーブル（Type-A ↔ Type-B） ― MIDIキーボード',
      amazonLinks: [
        { keyword: 'Lightning USBカメラアダプタ', linkLabel: 'カメラアダプタをAmazonで探す' },
        { keyword: 'USB Type-A Type-B ケーブル', linkLabel: 'Type-A ↔ Type-BケーブルをAmazonで探す' },
      ],
    },
    {
      heading: 'iPad（Lightning端子）',
      imageAlt: 'Lightning端子のiPadとMIDIキーボードの接続例',
      diagram: 'iPad ― カメラアダプタ ― ケーブル（Type-A ↔ Type-B） ― MIDIキーボード',
      amazonLinks: [
        { keyword: 'Lightning USBカメラアダプタ', linkLabel: 'カメラアダプタをAmazonで探す' },
        { keyword: 'USB Type-A Type-B ケーブル', linkLabel: 'Type-A ↔ Type-BケーブルをAmazonで探す' },
      ],
    },
  ],
  tipsHeading: '接続のヒント',
  tips: [
    'MIDIキーボードの電源が入っていることを確認してください。',
    '接続すると、アプリが自動的にMIDIデバイスを検出します。',
    'うまく接続できない場合は、ケーブルを抜き差ししたり、アプリを再起動してみてください。',
  ],
  midiChoiceLinkPrefix: 'キーボード選びの目安は、',
  midiChoiceLinkLabel: 'MIDIキーボードの選び方',
  midiChoiceLinkSuffix: 'もあわせてご覧ください。',
  contactLinkLabel: 'お問い合わせフォーム',
};

const HELP_IOS_MIDI_EN: HelpIosMidiCopy = {
  pageTitle: 'Using MIDI Devices on iPhone / iPad',
  helmetTitle: 'MIDI on iPhone / iPad — Jazzify',
  seoDescription:
    'How to connect a MIDI keyboard to Jazzify on iPhone or iPad. USB Type-C and Lightning connection steps and tips.',
  backButtonLabel: '← Back',
  backButtonAria: 'Go back to the previous page',
  intro:
    'Connecting a MIDI keyboard (digital piano) to your iPhone or iPad lets you practice with a more realistic playing setup. This page explains how to connect.',
  usbcHeading: 'iPhone / iPad with a USB Type-C Port',
  usbcBody:
    'On iPhone/iPad models with USB Type-C, you may be able to connect directly without a camera adapter. On iPhone, USB-C is used on iPhone 15 and later.',
  usbcExamples: [
    {
      heading: 'iPhone — Pattern 1 (Type-C → Type-B cable)',
      imageAlt: 'Example direct connection between a USB-C iPhone and a MIDI keyboard',
      diagram: 'iPhone — Cable (Type-C ↔ Type-B) — MIDI keyboard',
      amazonLinks: [
        { keyword: 'USB-C to USB-B cable', linkLabel: 'Search on Amazon' },
      ],
    },
    {
      heading: 'iPhone — Pattern 2 (Type-A → Type-B cable + hub)',
      imageAlt: 'Example MIDI keyboard connection via a USB-C hub on iPhone',
      diagram: 'iPhone — Type-C hub — Cable (Type-A ↔ Type-B) — MIDI keyboard',
      amazonLinks: [
        { keyword: 'USB-C hub', linkLabel: 'Search USB-C hubs on Amazon' },
        { keyword: 'USB-A to USB-B cable', linkLabel: 'Search USB-A to USB-B cables on Amazon' },
      ],
    },
    {
      heading: 'iPad — Pattern 1 (Type-C → Type-B cable)',
      imageAlt: 'Example direct connection between a USB-C iPad and a MIDI keyboard',
      diagram: 'iPad — Cable (Type-C ↔ Type-B) — MIDI keyboard',
      amazonLinks: [
        { keyword: 'USB-C to USB-B cable', linkLabel: 'Search on Amazon' },
      ],
    },
    {
      heading: 'iPad — Pattern 2 (Type-A → Type-B cable + hub)',
      imageAlt: 'Example MIDI keyboard connection via a USB-C hub on iPad',
      diagram: 'iPad — Type-C hub — Cable (Type-A ↔ Type-B) — MIDI keyboard',
      amazonLinks: [
        { keyword: 'USB-C hub', linkLabel: 'Search USB-C hubs on Amazon' },
        { keyword: 'USB-A to USB-B cable', linkLabel: 'Search USB-A to USB-B cables on Amazon' },
      ],
    },
  ],
  usbcClosing: 'Choose the cable that matches the ports on your MIDI keyboard.',
  lightningHeading: 'iPhone / iPad with a Lightning Port',
  lightningBody:
    'For iPhone/iPad models with a Lightning port, you need Apple\'s official "Lightning to USB Camera Adapter." On iPhone, Lightning is used on iPhone 14 and earlier. Connect in the order shown below.',
  lightningExamples: [
    {
      heading: 'iPhone (Lightning port)',
      imageAlt: 'Example connection between a Lightning iPhone and a MIDI keyboard',
      diagram: 'iPhone — Camera Adapter — Cable (Type-A ↔ Type-B) — MIDI keyboard',
      amazonLinks: [
        { keyword: 'Lightning to USB Camera Adapter', linkLabel: 'Search camera adapters on Amazon' },
        { keyword: 'USB-A to USB-B cable', linkLabel: 'Search USB-A to USB-B cables on Amazon' },
      ],
    },
    {
      heading: 'iPad (Lightning port)',
      imageAlt: 'Example connection between a Lightning iPad and a MIDI keyboard',
      diagram: 'iPad — Camera Adapter — Cable (Type-A ↔ Type-B) — MIDI keyboard',
      amazonLinks: [
        { keyword: 'Lightning to USB Camera Adapter', linkLabel: 'Search camera adapters on Amazon' },
        { keyword: 'USB-A to USB-B cable', linkLabel: 'Search USB-A to USB-B cables on Amazon' },
      ],
    },
  ],
  tipsHeading: 'Connection Tips',
  tips: [
    'Make sure your MIDI keyboard is powered on.',
    'Once connected, the app should detect your MIDI device automatically.',
    'If connection fails, try unplugging and replugging the cable, or restart the app.',
  ],
  midiChoiceLinkPrefix: 'For keyboard recommendations, also see ',
  midiChoiceLinkLabel: 'Choosing a MIDI Keyboard',
  midiChoiceLinkSuffix: '.',
  contactLinkLabel: 'Contact form',
};

const HELP_MIDI_KEYBOARD_CHOICE_JA: HelpMidiKeyboardChoiceCopy = {
  pageTitle: 'MIDIキーボードの選び方',
  helmetTitle: 'MIDIキーボードの選び方 — Jazzify',
  seoDescription:
    'Jazzifyで使うMIDIキーボードの選び方。小型キーボードとフルサイズの違い、おすすめモデルと注意点を紹介します。',
  backButtonLabel: '← 戻る',
  backButtonAria: '前のページに戻る',
  conclusionHeading: 'まず結論',
  conclusionLead:
    'このアプリをしっかり楽しむなら、49鍵以上のMIDIキーボードがおすすめです。迷ったら 61鍵 を選んでください。コード練習、左手・右手を使った練習、ジャズのボイシング練習にちょうどよいサイズです。',
  conclusionSmallKeyboard:
    '25〜37鍵の小型キーボードでも接続できますが、鍵盤数が少ないため、両手を使った練習や広い音域のコード練習では窮屈に感じることがあります。',
  conclusionFullSize: '88鍵は、本格的なピアノ練習やほかの音楽制作にも使いたい方向けです。',
  conclusionSummaryLabel: 'ひとことで：',
  conclusionSummary: '迷ったら61鍵。安く始めるなら49鍵以上。88鍵は本格派向け。',
  sizeHeading: '鍵数の位置づけ（目安）',
  sizeTable: `鍵盤数     位置づけ                    アプリでの考え方
25〜37鍵   お試し・持ち運び向き        使えるがジャズピアノ練習には狭い
49鍵       最低おすすめライン          まず楽しむならここから
61鍵       一番おすすめ               迷ったらこれ
88鍵       本格派・ピアノ兼用         ほか用途もあるなら選ぶ価値あり`,
  sizeNote:
    'ジャズピアノでは左手のルートやシェルボイシング、右手のコードやメロディを同時に扱うことが多く、鍵が少ないとすぐ狭く感じます。',
  modelsHeading: '機種の例（参考）',
  modelsIntro:
    'USB‑MIDIでシンプルに使える製品として、M‑Audio Keystation シリーズの一例です。価格は店舗・在庫・時期で変わるため、ここには固定では書きません。Amazonの検索結果一覧から探せます。',
  models: [
    {
      badge: 'まず試したい・省スペース',
      title: 'Keystation Mini 32',
      imageAlt: 'Keystation Mini 32 イメージ',
      body: 'アプリに触ってみたい・持ち運びたいとき向け。本格的な両手でのジャズピアノ練習というより、まず環境をそろえる段階向けです。',
      amazonSearch: { keyword: 'Keystation Mini 32', linkLabel: '一覧はこちら（Amazon）' },
    },
    {
      badge: '迷ったらこれ',
      title: 'Keystation 61 MK3',
      imageAlt: 'Keystation 61 MK3 イメージ',
      body: 'Jazzifyでのコード練習や両手ワークのバランスが一番取りやすいサイズです。迷ったときの標準になる機種クラスです。',
      amazonSearch: { keyword: 'Keystation 61 MK3', linkLabel: '一覧はこちら（Amazon）' },
    },
    {
      badge: 'フルレンジ／兼用したい人',
      title: 'Keystation 88 MK3',
      imageAlt: 'Keystation 88 MK3 イメージ',
      body: '88鍵すべてを使えるため、両手で広く音域を取る練習や、ピアノと同じ段数に慣れるのに向いています。DAWでの制作とも兼用しやすいです。設置場所と予算に余裕があるかもあわせて検討してください。',
      amazonSearch: { keyword: 'Keystation 88 MK3', linkLabel: '一覧はこちら（Amazon）' },
    },
  ],
  disclaimerHeading: 'MIDIキーボード単体では音は鳴りません',
  disclaimerBody:
    'MIDIキーボードは、そのまま電子ピアノのように内蔵スピーカーから鳴らす機器とは限りません。iPhone / iPad / PC / Mac などに接続し、対応するアプリやソフトウェア音源から音を出します。このアプリでも、対応するMIDIキーボードをホスト側に認識させたうえで練習します。',
  disclaimerNote:
    '多くの製品は説明文で「コンピューター上のバーチャル楽器などを演奏するためのUSB‑MIDIコントローラー」と案内されています。つまり音源本体ではなく、音源ソフトウェアへ演奏情報を送る入力デバイスと考えるとずれがありません。',
  iosMidiCrossLinkPrefix: 'ケーブルや接続手順は、',
  iosMidiCrossLinkLabel: 'iPhone/iPadでMIDIを使う',
  iosMidiCrossLinkSuffix: 'もあわせてご覧ください。',
};

const HELP_MIDI_KEYBOARD_CHOICE_EN: HelpMidiKeyboardChoiceCopy = {
  pageTitle: 'Choosing a MIDI Keyboard',
  helmetTitle: 'Choosing a MIDI Keyboard — Jazzify',
  seoDescription:
    'How to choose a MIDI keyboard for Jazzify. Compact vs full-size keyboards, recommended models, and buying tips.',
  backButtonLabel: '← Back',
  backButtonAria: 'Go back to the previous page',
  conclusionHeading: 'Quick Answer',
  conclusionLead:
    'For a solid Jazzify experience, we recommend a MIDI keyboard with at least 49 keys. If you are unsure, choose 61 keys — a good balance for chord practice, left-hand and right-hand work, and jazz voicing exercises.',
  conclusionSmallKeyboard:
    'Compact 25–37 key keyboards can connect, but the smaller range can feel cramped for two-hand practice and wide chord voicings.',
  conclusionFullSize:
    '88 keys are best if you also want full piano practice or plan to use the keyboard for music production.',
  conclusionSummaryLabel: 'In short:',
  conclusionSummary: 'Unsure? Go with 61 keys. Starting on a budget? At least 49 keys. 88 keys for serious players.',
  sizeHeading: 'Key Count Guide',
  sizeTable: `Keys       Role                         In Jazzify
25–37      Try-out / portable           Works, but tight for jazz piano practice
49         Minimum recommended          Good starting point for the app
61         Best all-around pick         Choose this if unsure
88         Full piano / multi-purpose   Worth it if you need the full range`,
  sizeNote:
    'Jazz piano often uses left-hand roots and shell voicings while the right hand handles chords and melody — a smaller keyboard feels cramped quickly.',
  modelsHeading: 'Example Models (reference)',
  modelsIntro:
    'As a simple USB-MIDI option, the M-Audio Keystation series is a common choice. Prices vary by store, stock, and season, so we do not list fixed prices here. You can browse Amazon search results for each model.',
  models: [
    {
      badge: 'Try it out / save space',
      title: 'Keystation Mini 32',
      imageAlt: 'Keystation Mini 32 image',
      body: 'Good for trying the app or traveling. Better for getting set up than for serious two-hand jazz piano practice.',
      amazonSearch: { keyword: 'Keystation Mini 32', linkLabel: 'View listings on Amazon' },
    },
    {
      badge: 'Best default pick',
      title: 'Keystation 61 MK3',
      imageAlt: 'Keystation 61 MK3 image',
      body: 'The easiest size to balance chord practice and two-hand work in Jazzify. A solid default if you are unsure.',
      amazonSearch: { keyword: 'Keystation 61 MK3', linkLabel: 'View listings on Amazon' },
    },
    {
      badge: 'Full range / multi-use',
      title: 'Keystation 88 MK3',
      imageAlt: 'Keystation 88 MK3 image',
      body: 'All 88 keys for wide two-hand practice and getting used to a full piano layout. Also works well with a DAW. Consider space and budget too.',
      amazonSearch: { keyword: 'Keystation 88 MK3', linkLabel: 'View listings on Amazon' },
    },
  ],
  disclaimerHeading: 'A MIDI Keyboard Does Not Make Sound on Its Own',
  disclaimerBody:
    'A MIDI keyboard is not always a self-contained digital piano with built-in speakers. You connect it to an iPhone, iPad, PC, or Mac and hear sound from a compatible app or software instrument. In Jazzify, you practice after the host device recognizes your MIDI keyboard.',
  disclaimerNote:
    'Many products describe themselves as "USB-MIDI controllers for playing virtual instruments on a computer." Think of them as input devices that send performance data to a sound source — not as the sound source itself.',
  iosMidiCrossLinkPrefix: 'For cables and connection steps, also see ',
  iosMidiCrossLinkLabel: 'MIDI on iPhone / iPad',
  iosMidiCrossLinkSuffix: '.',
};

const HELP_IOS_MIDI_DE: HelpIosMidiCopy = {
  pageTitle: 'MIDI-Geräte mit iPhone / iPad verwenden',
  helmetTitle: 'MIDI auf iPhone / iPad — Jazzify',
  seoDescription:
    'So verbindest du ein MIDI-Keyboard auf iPhone oder iPad mit Jazzify. Schritt-für-Schritt-Anleitung für USB Type-C und Lightning.',
  backButtonLabel: '← Zurück',
  backButtonAria: 'Zur vorherigen Seite zurückkehren',
  intro:
    'Wenn du ein MIDI-Keyboard (Digitalpiano) an dein iPhone oder iPad anschließt, übst du wie an einem echten Instrument. Hier zeigen wir dir, wie die Verbindung funktioniert.',
  usbcHeading: 'iPhone / iPad mit USB-C-Anschluss',
  usbcBody:
    'Bei iPhone/iPad-Modellen mit USB-C kannst du dein Keyboard oft direkt ohne Kamera-Adapter anschließen. Beim iPhone gibt es USB-C ab dem iPhone 15.',
  usbcExamples: [
    {
      heading: 'iPhone — Variante 1 (Type-C → Type-B-Kabel)',
      imageAlt: 'Beispiel für die direkte Verbindung zwischen USB-C-iPhone und MIDI-Keyboard',
      diagram: 'iPhone — Kabel (Type-C ↔ Type-B) — MIDI-Keyboard',
      amazonLinks: [
        { keyword: 'USB-C auf USB-B Kabel', linkLabel: 'Auf Amazon suchen' },
      ],
    },
    {
      heading: 'iPhone — Variante 2 (Type-A → Type-B-Kabel + Hub)',
      imageAlt: 'Beispiel für die Verbindung über einen USB-C-Hub am iPhone',
      diagram: 'iPhone — Type-C-Hub — Kabel (Type-A ↔ Type-B) — MIDI-Keyboard',
      amazonLinks: [
        { keyword: 'USB-C Hub', linkLabel: 'USB-C-Hubs auf Amazon suchen' },
        { keyword: 'USB-A auf USB-B Kabel', linkLabel: 'USB-A-zu-USB-B-Kabel auf Amazon suchen' },
      ],
    },
    {
      heading: 'iPad — Variante 1 (Type-C → Type-B-Kabel)',
      imageAlt: 'Beispiel für die direkte Verbindung zwischen USB-C-iPad und MIDI-Keyboard',
      diagram: 'iPad — Kabel (Type-C ↔ Type-B) — MIDI-Keyboard',
      amazonLinks: [
        { keyword: 'USB-C auf USB-B Kabel', linkLabel: 'Auf Amazon suchen' },
      ],
    },
    {
      heading: 'iPad — Variante 2 (Type-A → Type-B-Kabel + Hub)',
      imageAlt: 'Beispiel für die Verbindung über einen USB-C-Hub am iPad',
      diagram: 'iPad — Type-C-Hub — Kabel (Type-A ↔ Type-B) — MIDI-Keyboard',
      amazonLinks: [
        { keyword: 'USB-C Hub', linkLabel: 'USB-C-Hubs auf Amazon suchen' },
        { keyword: 'USB-A auf USB-B Kabel', linkLabel: 'USB-A-zu-USB-B-Kabel auf Amazon suchen' },
      ],
    },
  ],
  usbcClosing: 'Wähle das Kabel passend zum Anschluss deines MIDI-Keyboards.',
  lightningHeading: 'iPhone / iPad mit Lightning-Anschluss',
  lightningBody:
    'Für iPhone/iPad-Modelle mit Lightning-Anschluss benötigst du den offiziellen „Lightning auf USB Kamera-Adapter“ von Apple. Beim iPhone betrifft das iPhone 14 und älter. Verbinde alles in dieser Reihenfolge:',
  lightningExamples: [
    {
      heading: 'iPhone (Lightning-Anschluss)',
      imageAlt: 'Beispiel für die Verbindung zwischen Lightning-iPhone und MIDI-Keyboard',
      diagram: 'iPhone — Kamera-Adapter — Kabel (Type-A ↔ Type-B) — MIDI-Keyboard',
      amazonLinks: [
        { keyword: 'Lightning auf USB Kamera Adapter', linkLabel: 'Kamera-Adapter auf Amazon suchen' },
        { keyword: 'USB-A auf USB-B Kabel', linkLabel: 'USB-A-zu-USB-B-Kabel auf Amazon suchen' },
      ],
    },
    {
      heading: 'iPad (Lightning-Anschluss)',
      imageAlt: 'Beispiel für die Verbindung zwischen Lightning-iPad und MIDI-Keyboard',
      diagram: 'iPad — Kamera-Adapter — Kabel (Type-A ↔ Type-B) — MIDI-Keyboard',
      amazonLinks: [
        { keyword: 'Lightning auf USB Kamera Adapter', linkLabel: 'Kamera-Adapter auf Amazon suchen' },
        { keyword: 'USB-A auf USB-B Kabel', linkLabel: 'USB-A-zu-USB-B-Kabel auf Amazon suchen' },
      ],
    },
  ],
  tipsHeading: 'Tipps zur Verbindung',
  tips: [
    'Prüfe, ob dein MIDI-Keyboard eingeschaltet ist.',
    'Sobald es verbunden ist, erkennt die App dein MIDI-Gerät automatisch.',
    'Falls die Verbindung nicht klappt, stecke das Kabel kurz aus und wieder ein oder starte die App neu.',
  ],
  midiChoiceLinkPrefix: 'Empfehlungen für dein Setup findest du unter ',
  midiChoiceLinkLabel: 'MIDI-Keyboard auswählen',
  midiChoiceLinkSuffix: '.',
  contactLinkLabel: 'Kontaktformular',
};

const HELP_MIDI_KEYBOARD_CHOICE_DE: HelpMidiKeyboardChoiceCopy = {
  pageTitle: 'MIDI-Keyboard auswählen',
  helmetTitle: 'MIDI-Keyboard auswählen — Jazzify',
  seoDescription:
    'So wählst du das passende MIDI-Keyboard für Jazzify. Kompakte vs. große Tastaturen, Beispielmodelle und Tipps.',
  backButtonLabel: '← Zurück',
  backButtonAria: 'Zur vorherigen Seite zurückkehren',
  conclusionHeading: 'Kurz gesagt',
  conclusionLead:
    'Für ein gutes Jazzify-Erlebnis empfehlen wir mindestens 49 Tasten. Wenn du unsicher bist, wähle 61 Tasten – die ideale Balance für Akkorde, beidhändiges Spiel und Jazz-Voicings.',
  conclusionSmallKeyboard:
    'Kompakte Keyboards mit 25–37 Tasten funktionieren zwar, wirken bei beidhändigen Voicings aber schnell eng.',
  conclusionFullSize:
    '88 Tasten lohnen sich vor allem, wenn du zusätzlich klassisch Klavier übst oder Musik produzierst.',
  conclusionSummaryLabel: 'Auf einen Blick:',
  conclusionSummary: 'Unsicher? Nimm 61 Tasten. Günstiger Einstieg? Mindestens 49 Tasten. 88 Tasten für volle Klavierbreite.',
  sizeHeading: 'Tastenanzahl im Überblick',
  sizeTable: `Tasten     Eignung                        In Jazzify
25–37      Testen / unterwegs             Geht, aber eng für Jazzpiano
49         Empfohlenes Minimum            Guter Einstieg in die App
61         Bester Allrounder              Erste Wahl bei Unsicherheit
88         Voller Umfang / Allzweck       Stark bei vollem Klavierbedarf`,
  sizeNote:
    'Beim Jazzpiano greift die linke Hand oft Grundtöne und Shell-Voicings, während die rechte Akkorde oder Melodien spielt – zu wenig Tasten werden schnell eng.',
  modelsHeading: 'Beispielmodelle (zur Orientierung)',
  modelsIntro:
    'Die M-Audio Keystation-Serie ist eine verbreitete, unkomplizierte USB-MIDI-Wahl. Da Preise je nach Shop und Verfügbarkeit schwanken, findest du hier direkte Amazon-Suchlinks.',
  models: [
    {
      badge: 'Einstieg / platzsparend',
      title: 'Keystation Mini 32',
      imageAlt: 'Abbildung Keystation Mini 32',
      body: 'Praktisch zum Ausprobieren oder für unterwegs. Eher zum ersten Setup als für intensives beidhändiges Jazzpiano-Üben.',
      amazonSearch: { keyword: 'Keystation Mini 32', linkLabel: 'Auf Amazon ansehen' },
    },
    {
      badge: 'Beste Standardwahl',
      title: 'Keystation 61 MK3',
      imageAlt: 'Abbildung Keystation 61 MK3',
      body: 'Die ausgewogenste Größe für Akkordtraining und beidhändige Übungen in Jazzify. Eine solide Standardempfehlung.',
      amazonSearch: { keyword: 'Keystation 61 MK3', linkLabel: 'Auf Amazon ansehen' },
    },
    {
      badge: 'Voller Umfang / vielseitig',
      title: 'Keystation 88 MK3',
      imageAlt: 'Abbildung Keystation 88 MK3',
      body: 'Alle 88 Tasten für weite beidhändige Voicings und das gewohnte Klaviergefühl – auch stark in Kombination mit einer DAW.',
      amazonSearch: { keyword: 'Keystation 88 MK3', linkLabel: 'Auf Amazon ansehen' },
    },
  ],
  disclaimerHeading: 'Ein MIDI-Keyboard erzeugt allein keinen Ton',
  disclaimerBody:
    'Ein MIDI-Keyboard ist nicht unbedingt ein Digitalpiano mit eingebauten Lautsprechern. Du verbindest es mit iPhone, iPad, PC oder Mac und hörst den Klang über eine App oder Software-Instrumente.',
  disclaimerNote:
    'Viele Hersteller beschreiben sie als „USB-MIDI-Controller für virtuelle Instrumente“. Sie senden Spieldaten an einen Klangerzeuger – sie sind nicht selbst der Klangerzeuger.',
  iosMidiCrossLinkPrefix: 'Kabel und Anschlussschritte findest du unter ',
  iosMidiCrossLinkLabel: 'MIDI auf iPhone / iPad',
  iosMidiCrossLinkSuffix: '.',
};

const HELP_IOS_MIDI_FR: HelpIosMidiCopy = {
  pageTitle: 'Utiliser un appareil MIDI sur iPhone / iPad',
  helmetTitle: 'MIDI sur iPhone / iPad — Jazzify',
  seoDescription:
    'Comment connecter un clavier MIDI à Jazzify sur iPhone ou iPad. Étapes de connexion USB Type-C et Lightning et conseils pratiques.',
  backButtonLabel: '← Retour',
  backButtonAria: 'Revenir à la page précédente',
  intro:
    'Connecter un clavier MIDI (piano numérique) à votre iPhone ou iPad vous permet de vous entraîner dans des conditions proches d’un vrai instrument. Voici comment effectuer la connexion.',
  usbcHeading: 'iPhone / iPad avec port USB Type-C',
  usbcBody:
    'Sur les modèles d’iPhone ou d’iPad équipés d’un port USB-C, vous pouvez parfois vous connecter directement sans adaptateur caméra. Sur iPhone, l’USB-C est présent à partir de l’iPhone 15.',
  usbcExamples: [
    {
      heading: 'iPhone — Option 1 (câble Type-C → Type-B)',
      imageAlt: 'Exemple de connexion directe entre un iPhone USB-C et un clavier MIDI',
      diagram: 'iPhone — Câble (Type-C ↔ Type-B) — Clavier MIDI',
      amazonLinks: [
        { keyword: 'cable USB-C vers USB-B', linkLabel: 'Rechercher sur Amazon' },
      ],
    },
    {
      heading: 'iPhone — Option 2 (câble Type-A → Type-B + hub)',
      imageAlt: 'Exemple de connexion d’un clavier MIDI via un hub USB-C sur iPhone',
      diagram: 'iPhone — Hub Type-C — Câble (Type-A ↔ Type-B) — Clavier MIDI',
      amazonLinks: [
        { keyword: 'hub USB-C', linkLabel: 'Rechercher des hubs USB-C sur Amazon' },
        { keyword: 'cable USB-A vers USB-B', linkLabel: 'Rechercher des câbles USB-A vers USB-B sur Amazon' },
      ],
    },
    {
      heading: 'iPad — Option 1 (câble Type-C → Type-B)',
      imageAlt: 'Exemple de connexion directe entre un iPad USB-C et un clavier MIDI',
      diagram: 'iPad — Câble (Type-C ↔ Type-B) — Clavier MIDI',
      amazonLinks: [
        { keyword: 'cable USB-C vers USB-B', linkLabel: 'Rechercher sur Amazon' },
      ],
    },
    {
      heading: 'iPad — Option 2 (câble Type-A → Type-B + hub)',
      imageAlt: 'Exemple de connexion d’un clavier MIDI via un hub USB-C sur iPad',
      diagram: 'iPad — Hub Type-C — Câble (Type-A ↔ Type-B) — Clavier MIDI',
      amazonLinks: [
        { keyword: 'hub USB-C', linkLabel: 'Rechercher des hubs USB-C sur Amazon' },
        { keyword: 'cable USB-A vers USB-B', linkLabel: 'Rechercher des câbles USB-A vers USB-B sur Amazon' },
      ],
    },
  ],
  usbcClosing: 'Choisissez le câble adapté aux connecteurs de votre clavier MIDI.',
  lightningHeading: 'iPhone / iPad avec port Lightning',
  lightningBody:
    'Sur les modèles d’iPhone ou d’iPad avec port Lightning, vous avez besoin de l’« Adaptateur pour appareil photo Lightning vers USB » officiel d’Apple. Sur iPhone, le Lightning concerne l’iPhone 14 et les modèles antérieurs. Branchez dans l’ordre ci-dessous :',
  lightningExamples: [
    {
      heading: 'iPhone (port Lightning)',
      imageAlt: 'Exemple de connexion entre un iPhone Lightning et un clavier MIDI',
      diagram: 'iPhone — Adaptateur caméra — Câble (Type-A ↔ Type-B) — Clavier MIDI',
      amazonLinks: [
        { keyword: 'adaptateur Lightning vers USB appareil photo', linkLabel: 'Rechercher des adaptateurs sur Amazon' },
        { keyword: 'cable USB-A vers USB-B', linkLabel: 'Rechercher des câbles USB-A vers USB-B sur Amazon' },
      ],
    },
    {
      heading: 'iPad (port Lightning)',
      imageAlt: 'Exemple de connexion entre un iPad Lightning et un clavier MIDI',
      diagram: 'iPad — Adaptateur caméra — Câble (Type-A ↔ Type-B) — Clavier MIDI',
      amazonLinks: [
        { keyword: 'adaptateur Lightning vers USB appareil photo', linkLabel: 'Rechercher des adaptateurs sur Amazon' },
        { keyword: 'cable USB-A vers USB-B', linkLabel: 'Rechercher des câbles USB-A vers USB-B sur Amazon' },
      ],
    },
  ],
  tipsHeading: 'Conseils de connexion',
  tips: [
    'Vérifiez que votre clavier MIDI est bien allumé.',
    'Une fois branché, l’application détecte automatiquement votre appareil MIDI.',
    'Si la connexion échoue, débranchez puis rebranchez le câble, ou redémarrez l’application.',
  ],
  midiChoiceLinkPrefix: 'Pour des conseils d’achat, consultez également ',
  midiChoiceLinkLabel: 'Choisir un clavier MIDI',
  midiChoiceLinkSuffix: '.',
  contactLinkLabel: 'Formulaire de contact',
};

const HELP_IOS_MIDI_KO: HelpIosMidiCopy = {
  pageTitle: 'iPhone / iPad에서 MIDI 기기 사용하기',
  helmetTitle: 'iPhone / iPad MIDI — Jazzify',
  seoDescription:
    'iPhone 또는 iPad에서 MIDI 키보드를 Jazzify에 연결하는 방법. USB Type-C 및 Lightning 연결 절차와 팁을 안내합니다.',
  backButtonLabel: '← 뒤로',
  backButtonAria: '이전 페이지로 돌아가기',
  intro:
    'iPhone이나 iPad에 MIDI 키보드(디지털 피아노)를 연결하면 실제 연주에 가까운 환경으로 연습할 수 있어요. 연결 방법을 안내해 드릴게요.',
  usbcHeading: 'USB Type-C 포트가 있는 iPhone / iPad',
  usbcBody:
    'USB Type-C 포트가 있는 iPhone/iPad 모델은 카메라 어댑터 없이 직접 연결할 수 있는 경우가 많아요. iPhone은 iPhone 15 이후 모델부터 USB-C를 사용해요.',
  usbcExamples: [
    {
      heading: 'iPhone — 패턴 1 (Type-C → Type-B 케이블)',
      imageAlt: 'USB-C iPhone과 MIDI 키보드를 직접 연결한 예시',
      diagram: 'iPhone — 케이블 (Type-C ↔ Type-B) — MIDI 키보드',
      amazonLinks: [
        { keyword: 'USB-C to USB-B cable', linkLabel: 'Amazon에서 검색' },
      ],
    },
    {
      heading: 'iPhone — 패턴 2 (Type-A → Type-B 케이블 + 허브)',
      imageAlt: 'USB-C 허브를 통해 iPhone과 MIDI 키보드를 연결한 예시',
      diagram: 'iPhone — Type-C 허브 — 케이블 (Type-A ↔ Type-B) — MIDI 키보드',
      amazonLinks: [
        { keyword: 'USB-C hub', linkLabel: 'Amazon에서 USB-C 허브 검색' },
        { keyword: 'USB-A to USB-B cable', linkLabel: 'Amazon에서 USB-A to USB-B 케이블 검색' },
      ],
    },
    {
      heading: 'iPad — 패턴 1 (Type-C → Type-B 케이블)',
      imageAlt: 'USB-C iPad와 MIDI 키보드를 직접 연결한 예시',
      diagram: 'iPad — 케이블 (Type-C ↔ Type-B) — MIDI 키보드',
      amazonLinks: [
        { keyword: 'USB-C to USB-B cable', linkLabel: 'Amazon에서 검색' },
      ],
    },
    {
      heading: 'iPad — 패턴 2 (Type-A → Type-B 케이블 + 허브)',
      imageAlt: 'USB-C 허브를 통해 iPad와 MIDI 키보드를 연결한 예시',
      diagram: 'iPad — Type-C 허브 — 케이블 (Type-A ↔ Type-B) — MIDI 키보드',
      amazonLinks: [
        { keyword: 'USB-C hub', linkLabel: 'Amazon에서 USB-C 허브 검색' },
        { keyword: 'USB-A to USB-B cable', linkLabel: 'Amazon에서 USB-A to USB-B 케이블 검색' },
      ],
    },
  ],
  usbcClosing: '사용 중인 MIDI 키보드의 포트 규격에 맞는 케이블을 선택해 주세요.',
  lightningHeading: 'Lightning 포트가 있는 iPhone / iPad',
  lightningBody:
    'Lightning 포트가 있는 iPhone/iPad 모델은 Apple 정품 "Lightning-USB 카메라 어댑터"가 필요해요. iPhone은 iPhone 14 이전 모델이 Lightning 포트예요. 아래 순서대로 연결해 주세요.',
  lightningExamples: [
    {
      heading: 'iPhone (Lightning 포트)',
      imageAlt: 'Lightning iPhone과 MIDI 키보드를 연결한 예시',
      diagram: 'iPhone — 카메라 어댑터 — 케이블 (Type-A ↔ Type-B) — MIDI 키보드',
      amazonLinks: [
        { keyword: 'Lightning to USB Camera Adapter', linkLabel: 'Amazon에서 카메라 어댑터 검색' },
        { keyword: 'USB-A to USB-B cable', linkLabel: 'Amazon에서 USB-A to USB-B 케이블 검색' },
      ],
    },
    {
      heading: 'iPad (Lightning 포트)',
      imageAlt: 'Lightning iPad와 MIDI 키보드를 연결한 예시',
      diagram: 'iPad — 카메라 어댑터 — 케이블 (Type-A ↔ Type-B) — MIDI 키보드',
      amazonLinks: [
        { keyword: 'Lightning to USB Camera Adapter', linkLabel: 'Amazon에서 카메라 어댑터 검색' },
        { keyword: 'USB-A to USB-B cable', linkLabel: 'Amazon에서 USB-A to USB-B 케이블 검색' },
      ],
    },
  ],
  tipsHeading: '연결 팁',
  tips: [
    'MIDI 키보드 전원이 켜져 있는지 확인해 주세요.',
    '연결하면 앱이 MIDI 기기를 자동으로 인식해요.',
    '연결이 잘 안 되면 케이블을 뺐다가 다시 꽂거나 앱을 재시작해 보세요.',
  ],
  midiChoiceLinkPrefix: '키보드 선택 기준은 ',
  midiChoiceLinkLabel: 'MIDI 키보드 고르기',
  midiChoiceLinkSuffix: '도 함께 참고해 보세요.',
  contactLinkLabel: '문의하기',
};

const HELP_IOS_MIDI_IT: HelpIosMidiCopy = {
  pageTitle: 'Usare dispositivi MIDI su iPhone / iPad',
  helmetTitle: 'MIDI su iPhone / iPad — Jazzify',
  seoDescription:
    'Come collegare una tastiera MIDI a Jazzify su iPhone o iPad. Passaggi di connessione USB Type-C e Lightning e consigli pratici.',
  backButtonLabel: '← Indietro',
  backButtonAria: 'Torna alla pagina precedente',
  intro:
    'Collegare una tastiera MIDI (o un pianoforte digitale) al tuo iPhone o iPad ti permette di esercitarti in modo più realistico. Questa pagina spiega come collegarla.',
  usbcHeading: 'iPhone / iPad con porta USB Type-C',
  usbcBody:
    'Sui modelli di iPhone e iPad con porta USB-C spesso puoi collegarti direttamente senza adattatore per fotocamera. Su iPhone, la porta USB-C è presente da iPhone 15 in poi.',
  usbcExamples: [
    {
      heading: 'iPhone — Schema 1 (cavo Type-C → Type-B)',
      imageAlt: 'Esempio di connessione diretta tra un iPhone USB-C e una tastiera MIDI',
      diagram: 'iPhone — Cavo (Type-C ↔ Type-B) — Tastiera MIDI',
      amazonLinks: [
        { keyword: 'cavo USB-C a USB-B', linkLabel: 'Cerca su Amazon' },
      ],
    },
    {
      heading: 'iPhone — Schema 2 (cavo Type-A → Type-B + hub)',
      imageAlt: 'Esempio di connessione di una tastiera MIDI tramite hub USB-C su iPhone',
      diagram: 'iPhone — Hub Type-C — Cavo (Type-A ↔ Type-B) — Tastiera MIDI',
      amazonLinks: [
        { keyword: 'hub USB-C', linkLabel: 'Cerca hub USB-C su Amazon' },
        { keyword: 'cavo USB-A a USB-B', linkLabel: 'Cerca cavi USB-A a USB-B su Amazon' },
      ],
    },
    {
      heading: 'iPad — Schema 1 (cavo Type-C → Type-B)',
      imageAlt: 'Esempio di connessione diretta tra un iPad USB-C e una tastiera MIDI',
      diagram: 'iPad — Cavo (Type-C ↔ Type-B) — Tastiera MIDI',
      amazonLinks: [
        { keyword: 'cavo USB-C a USB-B', linkLabel: 'Cerca su Amazon' },
      ],
    },
    {
      heading: 'iPad — Schema 2 (cavo Type-A → Type-B + hub)',
      imageAlt: 'Esempio di connessione di una tastiera MIDI tramite hub USB-C su iPad',
      diagram: 'iPad — Hub Type-C — Cavo (Type-A ↔ Type-B) — Tastiera MIDI',
      amazonLinks: [
        { keyword: 'hub USB-C', linkLabel: 'Cerca hub USB-C su Amazon' },
        { keyword: 'cavo USB-A a USB-B', linkLabel: 'Cerca cavi USB-A a USB-B su Amazon' },
      ],
    },
  ],
  usbcClosing: 'Scegli il cavo compatibile con le porte della tua tastiera MIDI.',
  lightningHeading: 'iPhone / iPad con porta Lightning',
  lightningBody:
    'Per i modelli di iPhone e iPad con porta Lightning serve l’adattatore ufficiale Apple «Adattatore da Lightning a fotocamera USB». Su iPhone, la porta Lightning è presente su iPhone 14 e modelli precedenti. Collega nell’ordine seguente:',
  lightningExamples: [
    {
      heading: 'iPhone (porta Lightning)',
      imageAlt: 'Esempio di connessione tra un iPhone Lightning e una tastiera MIDI',
      diagram: 'iPhone — Adattatore fotocamera — Cavo (Type-A ↔ Type-B) — Tastiera MIDI',
      amazonLinks: [
        { keyword: 'Adattatore da Lightning a fotocamera USB', linkLabel: 'Cerca adattatori su Amazon' },
        { keyword: 'cavo USB-A a USB-B', linkLabel: 'Cerca cavi USB-A a USB-B su Amazon' },
      ],
    },
    {
      heading: 'iPad (porta Lightning)',
      imageAlt: 'Esempio di connessione tra un iPad Lightning e una tastiera MIDI',
      diagram: 'iPad — Adattatore fotocamera — Cavo (Type-A ↔ Type-B) — Tastiera MIDI',
      amazonLinks: [
        { keyword: 'Adattatore da Lightning a fotocamera USB', linkLabel: 'Cerca adattatori su Amazon' },
        { keyword: 'cavo USB-A a USB-B', linkLabel: 'Cerca cavi USB-A a USB-B su Amazon' },
      ],
    },
  ],
  tipsHeading: 'Consigli per la connessione',
  tips: [
    'Assicurati che la tastiera MIDI sia accesa.',
    'Una volta collegata, l’app rileva automaticamente il dispositivo MIDI.',
    'Se la connessione non riesce, scollega e ricollega il cavo oppure riavvia l’app.',
  ],
  midiChoiceLinkPrefix: 'Per consigli sulla scelta della tastiera, vedi anche ',
  midiChoiceLinkLabel: 'Scegliere una tastiera MIDI',
  midiChoiceLinkSuffix: '.',
  contactLinkLabel: 'Modulo di contatto',
};

const HELP_MIDI_KEYBOARD_CHOICE_IT: HelpMidiKeyboardChoiceCopy = {
  pageTitle: 'Scegliere una tastiera MIDI',
  helmetTitle: 'Scegliere una tastiera MIDI — Jazzify',
  seoDescription:
    'Come scegliere una tastiera MIDI per Jazzify. Tastiere compatte o complete, modelli consigliati e suggerimenti per l’acquisto.',
  backButtonLabel: '← Indietro',
  backButtonAria: 'Torna alla pagina precedente',
  conclusionHeading: 'Risposta rapida',
  conclusionLead:
    'Per un’esperienza solida con Jazzify consigliamo una tastiera MIDI con almeno 49 tasti. Se sei indeciso, scegli 61 tasti: il miglior equilibrio per accordi, studio a due mani e voicing jazz.',
  conclusionSmallKeyboard:
    'Le tastiere compatte da 25–37 tasti funzionano, ma l’estensione ridotta diventa presto stretta per i voicing a due mani.',
  conclusionFullSize:
    '88 tasti sono ideali se vuoi anche studiare pianoforte in modo completo o fare produzione musicale.',
  conclusionSummaryLabel: 'In sintesi:',
  conclusionSummary: 'Indeciso? Scegli 61 tasti. Budget contenuto? Almeno 49 tasti. 88 tasti per chi cerca l’estensione completa del pianoforte.',
  sizeHeading: 'Guida al numero di tasti',
  sizeTable: `Tasti      Uso                            In Jazzify
25–37      Prova / portatile              Funziona, ma stretta per il piano jazz
49         Minimo consigliato             Buon punto di partenza
61         Miglior compromesso            La scelta ideale se sei indeciso
88         Estensione completa / DAW      Consigliata per uso pianistico completo`,
  sizeNote:
    'Nel piano jazz la mano sinistra suona spesso fondamentali e shell voicing mentre la destra esegue accordi o melodia: pochi tasti diventano presto un limite.',
  modelsHeading: 'Modelli di esempio (riferimento)',
  modelsIntro:
    'Come soluzione USB-MIDI semplice e affidabile, la serie M-Audio Keystation è molto diffusa. Poiché i prezzi variano in base a negozio e disponibilità, puoi consultare direttamente i risultati su Amazon.',
  models: [
    {
      badge: 'Prova / salvaspazio',
      title: 'Keystation Mini 32',
      imageAlt: 'Immagine Keystation Mini 32',
      body: 'Comoda per provare l’app o viaggiare. Più adatta per iniziare che per uno studio approfondito a due mani.',
      amazonSearch: { keyword: 'Keystation Mini 32', linkLabel: 'Vedi su Amazon' },
    },
    {
      badge: 'Migliore scelta predefinita',
      title: 'Keystation 61 MK3',
      imageAlt: 'Immagine Keystation 61 MK3',
      body: 'La misura più equilibrata per studiare accordi e lavoro a due mani su Jazzify. Una scelta sicura se sei indeciso.',
      amazonSearch: { keyword: 'Keystation 61 MK3', linkLabel: 'Vedi su Amazon' },
    },
    {
      badge: 'Estensione completa / versatile',
      title: 'Keystation 88 MK3',
      imageAlt: 'Immagine Keystation 88 MK3',
      body: 'Tutti gli 88 tasti per voicing ampi a due mani e per abituarsi alla tastiera completa di un pianoforte; ottima anche con una DAW.',
      amazonSearch: { keyword: 'Keystation 88 MK3', linkLabel: 'Vedi su Amazon' },
    },
  ],
  disclaimerHeading: 'Una tastiera MIDI non produce suono da sola',
  disclaimerBody:
    'Una tastiera MIDI non è necessariamente un pianoforte digitale con altoparlanti integrati. Va collegata a iPhone, iPad, PC o Mac per ascoltare il suono generato da un’app o da uno strumento virtuale. In Jazzify inizi a suonare appena il dispositivo riconosce la tastiera.',
  disclaimerNote:
    'Molti prodotti sono descritti come «controller USB-MIDI per strumenti virtuali»: considerali dispositivi di input che inviano le note a un generatore sonoro, non il generatore stesso.',
  iosMidiCrossLinkPrefix: 'Per cavi e passaggi di collegamento, vedi anche ',
  iosMidiCrossLinkLabel: 'MIDI su iPhone / iPad',
  iosMidiCrossLinkSuffix: '.',
};


const HELP_MIDI_KEYBOARD_CHOICE_FR: HelpMidiKeyboardChoiceCopy = {
  pageTitle: 'Choisir un clavier MIDI',
  helmetTitle: 'Choisir un clavier MIDI — Jazzify',
  seoDescription:
    'Comment choisir un clavier MIDI pour Jazzify. Claviers compacts ou grand format, modèles de référence et conseils d’achat.',
  backButtonLabel: '← Retour',
  backButtonAria: 'Revenir à la page précédente',
  conclusionHeading: 'En bref',
  conclusionLead:
    'Pour profiter pleinement de Jazzify, nous recommandons un clavier MIDI d’au moins 49 touches. Si vous hésitez, choisissez 61 touches : le meilleur équilibre pour les accords, le jeu à deux mains et les voicings jazz.',
  conclusionSmallKeyboard:
    'Les claviers compacts de 25 à 37 touches fonctionnent aussi, mais leur tessiture réduite devient vite étroite pour les voicings à deux mains.',
  conclusionFullSize:
    '88 touches conviennent si vous souhaitez également travailler le piano classique ou produire de la musique.',
  conclusionSummaryLabel: 'À retenir :',
  conclusionSummary: 'En cas de doute : 61 touches. Pour débuter à petit budget : 49 touches minimum. 88 touches pour un toucher et une tessiture de piano complet.',
  sizeHeading: 'Repères selon le nombre de touches',
  sizeTable: `Touches    Usage                          Dans Jazzify
25–37      Découverte / nomadisme         Fonctionne, mais étroit pour le jazz
49         Minimum recommandé             Bon point de départ
61         Meilleur compromis             Le choix idéal si vous hésitez
88         Tessiture complète / polyval.  Recommandé pour un usage piano complet`,
  sizeNote:
    'Au piano jazz, la main gauche joue souvent les fondamentales et shell voicings pendant que la main droite assure les accords ou la mélodie : trop peu de touches deviennent vite limitantes.',
  modelsHeading: 'Exemples de modèles (à titre indicatif)',
  modelsIntro:
    'Pour une solution USB-MIDI simple et fiable, la série M-Audio Keystation est un choix courant. Les prix variant selon les revendeurs et les stocks, vous pouvez consulter les résultats directement sur Amazon.',
  models: [
    {
      badge: 'Découverte / gain de place',
      title: 'Keystation Mini 32',
      imageAlt: 'Visuel Keystation Mini 32',
      body: 'Pratique pour tester l’application ou voyager. Davantage pensé comme premier équipement que pour un travail intensif du jazz à deux mains.',
      amazonSearch: { keyword: 'Keystation Mini 32', linkLabel: 'Voir sur Amazon' },
    },
    {
      badge: 'Meilleur choix par défaut',
      title: 'Keystation 61 MK3',
      imageAlt: 'Visuel Keystation 61 MK3',
      body: 'La taille la plus équilibrée pour travailler les accords et le jeu à deux mains dans Jazzify. Une valeur sûre si vous hésitez.',
      amazonSearch: { keyword: 'Keystation 61 MK3', linkLabel: 'Voir sur Amazon' },
    },
    {
      badge: 'Tessiture complète / polyvalent',
      title: 'Keystation 88 MK3',
      imageAlt: 'Visuel Keystation 88 MK3',
      body: 'Les 88 touches complètes pour des voicings larges à deux mains et des repères identiques au piano acoustique — également très pratique avec un DAW.',
      amazonSearch: { keyword: 'Keystation 88 MK3', linkLabel: 'Voir sur Amazon' },
    },
  ],
  disclaimerHeading: 'Un clavier MIDI ne produit pas de son tout seul',
  disclaimerBody:
    'Un clavier MIDI n’est pas nécessairement un piano numérique avec haut-parleurs intégrés. Vous le connectez à un iPhone, iPad, PC ou Mac afin d’entendre le son produit par une application ou un instrument virtuel.',
  disclaimerNote:
    'Beaucoup de fabricants les présentent comme des « contrôleurs USB-MIDI pour instruments virtuels ». Voyez-les comme un périphérique d’entrée envoyant vos notes à un générateur sonore.',
  iosMidiCrossLinkPrefix: 'Pour les câbles et étapes de connexion, consultez aussi ',
  iosMidiCrossLinkLabel: 'MIDI sur iPhone / iPad',
  iosMidiCrossLinkSuffix: '.',
};

const HELP_MIDI_KEYBOARD_CHOICE_KO: HelpMidiKeyboardChoiceCopy = {
  pageTitle: 'MIDI 키보드 고르기',
  helmetTitle: 'MIDI 키보드 고르기 — Jazzify',
  seoDescription:
    'Jazzify용 MIDI 키보드 선택 가이드. 컴팩트형과 풀사이즈 비교, 추천 모델 및 구매 팁을 안내합니다.',
  backButtonLabel: '← 뒤로',
  backButtonAria: '이전 페이지로 돌아가기',
  conclusionHeading: '핵심 요약',
  conclusionLead:
    'Jazzify를 쾌적하게 즐기려면 최소 49건반 이상의 MIDI 키보드를 추천해요. 고민된다면 61건반을 선택하세요. 코드 연습, 양손 연습, 재즈 보이싱 연습까지 가장 균형 잡힌 크기예요.',
  conclusionSmallKeyboard:
    '25~37건반 소형 키보드도 연결은 되지만, 양손 연습이나 넓은 코드 보이싱을 하기에는 건반 수가 금방 부족해질 수 있어요.',
  conclusionFullSize:
    '본격적인 피아노 연습이나 음악 작업(DAW)까지 함께 염두에 둔다면 88건반이 가장 좋아요.',
  conclusionSummaryLabel: '한 줄 정리:',
  conclusionSummary: '고민되면 61건반, 가성비 입문은 최소 49건반, 본격 피아노 용도는 88건반.',
  sizeHeading: '건반 수별 가이드',
  sizeTable: `건반 수    용도                           Jazzify에서
25–37      입문 체험 / 휴대용             작동하지만 재즈 피아노 연습엔 좁음
49         최소 권장                      앱 시작용으로 무난함
61         가장 균형 잡힌 선택            고민된다면 이 크기 추천
88         풀 피아노 / 다목적             넓은 음역이 필요하다면 추천`,
  sizeNote:
    '재즈 피아노는 왼손으로 루트나 셸 보이싱을 치고 오른손으로 코드와 멜로디를 연주하는 경우가 많아, 건반 수가 적으면 금방 답답해져요.',
  modelsHeading: '참고 모델 예시',
  modelsIntro:
    '간편한 USB-MIDI 키보드로는 M-Audio Keystation 시리즈를 많이 사용해요. 가격은 판매처와 재고에 따라 달라지므로 Amazon 검색 결과에서 최신 가격을 확인해 보세요.',
  models: [
    {
      badge: '체험용 / 공간 절약',
      title: 'Keystation Mini 32',
      imageAlt: 'Keystation Mini 32 이미지',
      body: '앱을 가볍게 체험하거나 이동 중 사용하기 좋아요. 본격적인 양손 재즈 피아노 연습보다는 가벼운 입문용에 가까워요.',
      amazonSearch: { keyword: 'Keystation Mini 32', linkLabel: 'Amazon에서 보기' },
    },
    {
      badge: '가장 무난한 추천',
      title: 'Keystation 61 MK3',
      imageAlt: 'Keystation 61 MK3 이미지',
      body: 'Jazzify에서 코드 연습과 양손 연습의 균형을 맞추기 가장 좋은 크기예요. 고민될 때 선택하면 실패가 적어요.',
      amazonSearch: { keyword: 'Keystation 61 MK3', linkLabel: 'Amazon에서 보기' },
    },
    {
      badge: '풀 음역 / 다목적',
      title: 'Keystation 88 MK3',
      imageAlt: 'Keystation 88 MK3 이미지',
      body: '88건반 전체로 넓은 양손 보이싱과 풀 피아노 감각을 익힐 수 있어요. DAW 작업과도 잘 맞으며, 설치 공간과 예산을 함께 고려해 보세요.',
      amazonSearch: { keyword: 'Keystation 88 MK3', linkLabel: 'Amazon에서 보기' },
    },
  ],
  disclaimerHeading: 'MIDI 키보드는 단독으로 소리가 나지 않아요',
  disclaimerBody:
    'MIDI 키보드는 스피커가 내장된 디지털 피아노와 다를 수 있어요. iPhone, iPad, PC, Mac에 연결해 앱이나 가상 악기에서 소리를 내는 방식이에요. Jazzify에서는 기기가 MIDI 키보드를 인식한 뒤 바로 연습할 수 있어요.',
  disclaimerNote:
    '많은 제품이 "컴퓨터 가상 악기 연주용 USB-MIDI 컨트롤러"로 소개돼요. 스스로 소리를 내는 악기가 아니라 음원에 연주 신호를 보내는 입력 장치라고 생각하면 쉬워요.',
  iosMidiCrossLinkPrefix: '케이블과 연결 방법은 ',
  iosMidiCrossLinkLabel: 'iPhone / iPad에서 MIDI 기기 사용하기',
  iosMidiCrossLinkSuffix: '도 함께 확인해 보세요.',
};

const HELP_IOS_MIDI_ZH_HANT: HelpIosMidiCopy = {
  pageTitle: '在 iPhone / iPad 上使用 MIDI 裝置',
  helmetTitle: 'iPhone / iPad MIDI — Jazzify',
  seoDescription:
    '如何在 iPhone 或 iPad 上將 MIDI 鍵盤連接到 Jazzify。USB Type-C 與 Lightning 連線步驟與技巧。',
  backButtonLabel: '← 返回',
  backButtonAria: '返回上一頁',
  intro:
    '將 MIDI 鍵盤（或電鋼琴）連接到 iPhone 或 iPad，能以更接近真實樂器的手感進行練習。本頁說明具體的連接方式。',
  usbcHeading: '配備 USB Type-C 連接埠的 iPhone / iPad',
  usbcBody:
    '配備 USB Type-C 的 iPhone/iPad 機型，通常無需相機轉接器即可直接連接。iPhone 自 iPhone 15 起改用 USB-C 介面。',
  usbcExamples: [
    {
      heading: 'iPhone — 方式 1（Type-C → Type-B 傳輸線）',
      imageAlt: 'USB-C iPhone 直接連接 MIDI 鍵盤的範例',
      diagram: 'iPhone — 傳輸線 (Type-C ↔ Type-B) — MIDI 鍵盤',
      amazonLinks: [
        { keyword: 'USB-C to USB-B cable', linkLabel: '在 Amazon 搜尋' },
      ],
    },
    {
      heading: 'iPhone — 方式 2（Type-A → Type-B 傳輸線 + 集線器）',
      imageAlt: '透過 USB-C 集線器將 MIDI 鍵盤連接至 iPhone 的範例',
      diagram: 'iPhone — Type-C 集線器 — 傳輸線 (Type-A ↔ Type-B) — MIDI 鍵盤',
      amazonLinks: [
        { keyword: 'USB-C hub', linkLabel: '在 Amazon 搜尋 USB-C 集線器' },
        { keyword: 'USB-A to USB-B cable', linkLabel: '在 Amazon 搜尋 USB-A 轉 USB-B 傳輸線' },
      ],
    },
    {
      heading: 'iPad — 方式 1（Type-C → Type-B 傳輸線）',
      imageAlt: 'USB-C iPad 直接連接 MIDI 鍵盤的範例',
      diagram: 'iPad — 傳輸線 (Type-C ↔ Type-B) — MIDI 鍵盤',
      amazonLinks: [
        { keyword: 'USB-C to USB-B cable', linkLabel: '在 Amazon 搜尋' },
      ],
    },
    {
      heading: 'iPad — 方式 2（Type-A → Type-B 傳輸線 + 集線器）',
      imageAlt: '透過 USB-C 集線器將 MIDI 鍵盤連接至 iPad 的範例',
      diagram: 'iPad — Type-C 集線器 — 傳輸線 (Type-A ↔ Type-B) — MIDI 鍵盤',
      amazonLinks: [
        { keyword: 'USB-C hub', linkLabel: '在 Amazon 搜尋 USB-C 集線器' },
        { keyword: 'USB-A to USB-B cable', linkLabel: '在 Amazon 搜尋 USB-A 轉 USB-B 傳輸線' },
      ],
    },
  ],
  usbcClosing: '請依你的 MIDI 鍵盤連接埠規格挑選對應的傳輸線。',
  lightningHeading: '配備 Lightning 連接埠的 iPhone / iPad',
  lightningBody:
    '配備 Lightning 連接埠的 iPhone/iPad 機型，需要 Apple 原廠「Lightning 對 USB 相機轉接器」。iPhone 14 及更早機型皆為 Lightning 介面。請依以下順序連接：',
  lightningExamples: [
    {
      heading: 'iPhone（Lightning 連接埠）',
      imageAlt: 'Lightning iPhone 連接 MIDI 鍵盤的範例',
      diagram: 'iPhone — 相機轉接器 — 傳輸線 (Type-A ↔ Type-B) — MIDI 鍵盤',
      amazonLinks: [
        { keyword: 'Lightning to USB Camera Adapter', linkLabel: '在 Amazon 搜尋相機轉接器' },
        { keyword: 'USB-A to USB-B cable', linkLabel: '在 Amazon 搜尋 USB-A 轉 USB-B 傳輸線' },
      ],
    },
    {
      heading: 'iPad（Lightning 連接埠）',
      imageAlt: 'Lightning iPad 連接 MIDI 鍵盤的範例',
      diagram: 'iPad — 相機轉接器 — 傳輸線 (Type-A ↔ Type-B) — MIDI 鍵盤',
      amazonLinks: [
        { keyword: 'Lightning to USB Camera Adapter', linkLabel: '在 Amazon 搜尋相機轉接器' },
        { keyword: 'USB-A to USB-B cable', linkLabel: '在 Amazon 搜尋 USB-A 轉 USB-B 傳輸線' },
      ],
    },
  ],
  tipsHeading: '連線小提示',
  tips: [
    '請確認 MIDI 鍵盤已開啟電源。',
    '連接完成後，App 通常會自動偵測你的 MIDI 裝置。',
    '若連線失敗，請嘗試重新插拔傳輸線，或重新啟動 App。',
  ],
  midiChoiceLinkPrefix: '若想了解鍵盤選購建議，也請參考 ',
  midiChoiceLinkLabel: '如何挑選 MIDI 鍵盤',
  midiChoiceLinkSuffix: '。',
  contactLinkLabel: '聯絡表單',
};

const HELP_MIDI_KEYBOARD_CHOICE_ZH_HANT: HelpMidiKeyboardChoiceCopy = {
  pageTitle: '如何挑選 MIDI 鍵盤',
  helmetTitle: 'MIDI 鍵盤選購 — Jazzify',
  seoDescription:
    '如何為 Jazzify 挑選 MIDI 鍵盤。迷你與標準尺寸比較、參考型號與選購建議。',
  backButtonLabel: '← 返回',
  backButtonAria: '返回上一頁',
  conclusionHeading: '快速結論',
  conclusionLead:
    '想要流暢體驗 Jazzify，建議至少選擇 49 鍵以上的 MIDI 鍵盤。若猶豫不決，選 61 鍵最穩妥——在和弦練習、雙手配合與爵士 Voicing 之間取得最佳平衡。',
  conclusionSmallKeyboard:
    '25–37 鍵的迷你鍵盤雖然可以連線，但音域偏窄，練雙手與較寬的和弦 Voicing 時很快會覺得侷促。',
  conclusionFullSize:
    '如果同時想完整練鋼琴或進行編曲製作，88 鍵會是最合適的選擇。',
  conclusionSummaryLabel: '一句話總結：',
  conclusionSummary: '拿不定主意就選 61 鍵；預算有限至少 49 鍵；追求完整鋼琴體驗選 88 鍵。',
  sizeHeading: '鍵數選擇指南',
  sizeTable: `鍵數       定位                     在 Jazzify 中的體驗
25–37      試玩 / 攜帶型            可用，但練爵士鋼琴會偏窄
49         最低建議                 入門起步沒問題
61         最均衡推薦               猶豫不決時的首選
88         完整鋼琴 / 多用途        需要完整音域時值得入手`,
  sizeNote:
    '爵士鋼琴常需要左手彈根音或 Shell voicing、右手彈和弦或旋律，鍵數太少很快就會不夠用。',
  modelsHeading: '參考型號範例',
  modelsIntro:
    '若想找簡單好用的 USB-MIDI 鍵盤，M-Audio Keystation 系列是很常見的選擇。因各通路價格與庫存時常變動，這裡不標示固定售價，可直接透過 Amazon 查看各型號。',
  models: [
    {
      badge: '試玩 / 省空間',
      title: 'Keystation Mini 32',
      imageAlt: 'Keystation Mini 32 圖片',
      body: '適合先體驗 App 或外出攜帶，偏重輕便上手，而非深入的雙手爵士鋼琴練習。',
      amazonSearch: { keyword: 'Keystation Mini 32', linkLabel: '在 Amazon 查看' },
    },
    {
      badge: '最推薦預設款',
      title: 'Keystation 61 MK3',
      imageAlt: 'Keystation 61 MK3 圖片',
      body: '在 Jazzify 中最容易兼顧和弦與雙手練習的尺寸，拿不定主意時的安心首選。',
      amazonSearch: { keyword: 'Keystation 61 MK3', linkLabel: '在 Amazon 查看' },
    },
    {
      badge: '完整音域 / 多用途',
      title: 'Keystation 88 MK3',
      imageAlt: 'Keystation 88 MK3 圖片',
      body: '完整 88 鍵適合寬廣的雙手 Voicing 與熟悉標準鋼琴配置，也非常適合搭配 DAW 使用，選購時請一併考量擺放空間與預算。',
      amazonSearch: { keyword: 'Keystation 88 MK3', linkLabel: '在 Amazon 查看' },
    },
  ],
  disclaimerHeading: 'MIDI 鍵盤本身不會發出聲音',
  disclaimerBody:
    'MIDI 鍵盤不一定像電鋼琴那樣內建喇叭，而是需要連接到 iPhone、iPad、PC 或 Mac，由相容的 App 或軟體音源發出聲音。在 Jazzify 中，只要裝置辨識到 MIDI 鍵盤即可開始練習。',
  disclaimerNote:
    '許多產品會標示為「用於電腦虛擬樂器的 USB-MIDI 控制器」。可以把它想成將演奏訊號傳給音源的輸入裝置，而不是發聲本體。',
  iosMidiCrossLinkPrefix: '關於傳輸線與連線步驟，也請參考 ',
  iosMidiCrossLinkLabel: '在 iPhone / iPad 上使用 MIDI 裝置',
  iosMidiCrossLinkSuffix: '。',
};

const HELP_IOS_MIDI_ES: HelpIosMidiCopy = {
  pageTitle: 'Usar dispositivos MIDI en iPhone / iPad',
  helmetTitle: 'MIDI en iPhone / iPad — Jazzify',
  seoDescription:
    'Cómo conectar un teclado MIDI a Jazzify en iPhone o iPad. Pasos y consejos para puertos USB Type-C y Lightning.',
  backButtonLabel: '← Volver',
  backButtonAria: 'Volver a la página anterior',
  intro:
    'Conectar un teclado MIDI (o piano digital) a tu iPhone o iPad te permite practicar de una forma mucho más realista. Aquí te explicamos cómo conectarlo.',
  usbcHeading: 'iPhone / iPad con puerto USB Type-C',
  usbcBody:
    'En modelos de iPhone o iPad con USB Type-C, a menudo puedes conectarte directamente sin adaptador de cámara. En iPhone, el puerto USB-C está disponible desde el iPhone 15 en adelante.',
  usbcExamples: [
    {
      heading: 'iPhone — Opción 1 (cable Type-C → Type-B)',
      imageAlt: 'Ejemplo de conexión directa entre un iPhone USB-C y un teclado MIDI',
      diagram: 'iPhone — Cable (Type-C ↔ Type-B) — Teclado MIDI',
      amazonLinks: [
        { keyword: 'cable USB-C a USB-B', linkLabel: 'Buscar en Amazon' },
      ],
    },
    {
      heading: 'iPhone — Opción 2 (cable Type-A → Type-B + hub)',
      imageAlt: 'Ejemplo de conexión de un teclado MIDI mediante un hub USB-C en iPhone',
      diagram: 'iPhone — Hub Type-C — Cable (Type-A ↔ Type-B) — Teclado MIDI',
      amazonLinks: [
        { keyword: 'hub USB-C', linkLabel: 'Buscar hubs USB-C en Amazon' },
        { keyword: 'cable USB-A a USB-B', linkLabel: 'Buscar cables USB-A a USB-B en Amazon' },
      ],
    },
    {
      heading: 'iPad — Opción 1 (cable Type-C → Type-B)',
      imageAlt: 'Ejemplo de conexión directa entre un iPad USB-C y un teclado MIDI',
      diagram: 'iPad — Cable (Type-C ↔ Type-B) — Teclado MIDI',
      amazonLinks: [
        { keyword: 'cable USB-C a USB-B', linkLabel: 'Buscar en Amazon' },
      ],
    },
    {
      heading: 'iPad — Opción 2 (cable Type-A → Type-B + hub)',
      imageAlt: 'Ejemplo de conexión de un teclado MIDI mediante un hub USB-C en iPad',
      diagram: 'iPad — Hub Type-C — Cable (Type-A ↔ Type-B) — Teclado MIDI',
      amazonLinks: [
        { keyword: 'hub USB-C', linkLabel: 'Buscar hubs USB-C en Amazon' },
        { keyword: 'cable USB-A a USB-B', linkLabel: 'Buscar cables USB-A a USB-B en Amazon' },
      ],
    },
  ],
  usbcClosing: 'Elige el cable que coincida con los puertos de tu teclado MIDI.',
  lightningHeading: 'iPhone / iPad con puerto Lightning',
  lightningBody:
    'Para modelos de iPhone o iPad con puerto Lightning necesitas el «Adaptador de conector Lightning a USB para cámaras» oficial de Apple. En iPhone, el puerto Lightning corresponde al iPhone 14 y anteriores. Conecta en el orden siguiente:',
  lightningExamples: [
    {
      heading: 'iPhone (puerto Lightning)',
      imageAlt: 'Ejemplo de conexión entre un iPhone Lightning y un teclado MIDI',
      diagram: 'iPhone — Adaptador de cámara — Cable (Type-A ↔ Type-B) — Teclado MIDI',
      amazonLinks: [
        { keyword: 'Adaptador Lightning a USB para camaras', linkLabel: 'Buscar adaptadores en Amazon' },
        { keyword: 'cable USB-A a USB-B', linkLabel: 'Buscar cables USB-A a USB-B en Amazon' },
      ],
    },
    {
      heading: 'iPad (puerto Lightning)',
      imageAlt: 'Ejemplo de conexión entre un iPad Lightning y un teclado MIDI',
      diagram: 'iPad — Adaptador de cámara — Cable (Type-A ↔ Type-B) — Teclado MIDI',
      amazonLinks: [
        { keyword: 'Adaptador Lightning a USB para camaras', linkLabel: 'Buscar adaptadores en Amazon' },
        { keyword: 'cable USB-A a USB-B', linkLabel: 'Buscar cables USB-A a USB-B en Amazon' },
      ],
    },
  ],
  tipsHeading: 'Consejos de conexión',
  tips: [
    'Asegúrate de que el teclado MIDI esté encendido.',
    'Una vez conectado, la app detectará automáticamente tu dispositivo MIDI.',
    'Si falla la conexión, desconecta y vuelve a conectar el cable o reinicia la app.',
  ],
  midiChoiceLinkPrefix: 'Para recomendaciones de compra, consulta también ',
  midiChoiceLinkLabel: 'Elegir un teclado MIDI',
  midiChoiceLinkSuffix: '.',
  contactLinkLabel: 'Formulario de contacto',
};

const HELP_MIDI_KEYBOARD_CHOICE_ES: HelpMidiKeyboardChoiceCopy = {
  pageTitle: 'Elegir un teclado MIDI',
  helmetTitle: 'Elegir un teclado MIDI — Jazzify',
  seoDescription:
    'Cómo elegir un teclado MIDI para Jazzify. Comparativa por número de teclas, modelos recomendados y consejos de compra.',
  backButtonLabel: '← Volver',
  backButtonAria: 'Volver a la página anterior',
  conclusionHeading: 'Respuesta rápida',
  conclusionLead:
    'Para disfrutar bien de Jazzify recomendamos un teclado MIDI de al menos 49 teclas. Si tienes dudas, elige 61 teclas: el mejor equilibrio para acordes, práctica a dos manos y voicings de jazz.',
  conclusionSmallKeyboard:
    'Los teclados compactos de 25–37 teclas se pueden conectar, pero su rango reducido se queda corto pronto para voicings a dos manos.',
  conclusionFullSize:
    '88 teclas son ideales si además quieres practicar piano completo o producir música.',
  conclusionSummaryLabel: 'En resumen:',
  conclusionSummary: '¿Con dudas? 61 teclas. ¿Presupuesto ajustado? Al menos 49 teclas. 88 teclas si buscas rango completo de piano.',
  sizeHeading: 'Guía según el número de teclas',
  sizeTable: `Teclas     Uso                            En Jazzify
25–37      Prueba / portátil              Funciona, pero estrecho para piano jazz
49         Mínimo recomendado             Buen punto de partida
61         Mejor equilibrio               La mejor opción si tienes dudas
88         Piano completo / multiuso      Vale la pena si necesitas todo el rango`,
  sizeNote:
    'En el piano jazz la mano izquierda suele tocar fundamentales y shell voicings mientras la derecha toca acordes o melodía: pocas teclas limitan muy rápido.',
  modelsHeading: 'Modelos de ejemplo (referencia)',
  modelsIntro:
    'Como opción USB-MIDI sencilla y fiable, la serie M-Audio Keystation es muy habitual. Como los precios cambian según tienda y stock, puedes consultar las búsquedas directamente en Amazon.',
  models: [
    {
      badge: 'Probar / ahorrar espacio',
      title: 'Keystation Mini 32',
      imageAlt: 'Imagen de Keystation Mini 32',
      body: 'Práctico para probar la app o viajar. Más pensado para empezar que para una práctica intensa a dos manos.',
      amazonSearch: { keyword: 'Keystation Mini 32', linkLabel: 'Ver en Amazon' },
    },
    {
      badge: 'Mejor opción general',
      title: 'Keystation 61 MK3',
      imageAlt: 'Imagen de Keystation 61 MK3',
      body: 'El tamaño más equilibrado para trabajar acordes y dos manos en Jazzify. Una apuesta segura si dudas.',
      amazonSearch: { keyword: 'Keystation 61 MK3', linkLabel: 'Ver en Amazon' },
    },
    {
      badge: 'Rango completo / versátil',
      title: 'Keystation 88 MK3',
      imageAlt: 'Imagen de Keystation 88 MK3',
      body: 'Las 88 teclas completas para voicings amplios a dos manos y acostumbrarte a un piano completo; también funciona genial con un DAW.',
      amazonSearch: { keyword: 'Keystation 88 MK3', linkLabel: 'Ver en Amazon' },
    },
  ],
  disclaimerHeading: 'Un teclado MIDI no produce sonido por sí solo',
  disclaimerBody:
    'Un teclado MIDI no siempre es un piano digital con altavoces integrados. Se conecta a un iPhone, iPad, PC o Mac para escuchar el sonido desde una app o instrumento virtual. En Jazzify practicas en cuanto el dispositivo reconoce tu teclado.',
  disclaimerNote:
    'Muchos productos se describen como «controladores USB-MIDI para instrumentos virtuales»: piénsalos como dispositivos de entrada que envían notas a un generador de sonido, no como el generador en sí.',
  iosMidiCrossLinkPrefix: 'Para cables y pasos de conexión, consulta también ',
  iosMidiCrossLinkLabel: 'MIDI en iPhone / iPad',
  iosMidiCrossLinkSuffix: '.',
};

const HELP_IOS_MIDI_COPY: Partial<Record<HelpLocale, HelpIosMidiCopy>> & { ja: HelpIosMidiCopy; en: HelpIosMidiCopy } = {
  ja: HELP_IOS_MIDI_JA,
  en: HELP_IOS_MIDI_EN,
  de: HELP_IOS_MIDI_DE,
  fr: HELP_IOS_MIDI_FR,
  ko: HELP_IOS_MIDI_KO,
  'zh-Hant': HELP_IOS_MIDI_ZH_HANT,
  it: HELP_IOS_MIDI_IT,
  es: HELP_IOS_MIDI_ES,
};

const HELP_MIDI_KEYBOARD_CHOICE_COPY: Partial<Record<HelpLocale, HelpMidiKeyboardChoiceCopy>> & { ja: HelpMidiKeyboardChoiceCopy; en: HelpMidiKeyboardChoiceCopy } = {
  ja: HELP_MIDI_KEYBOARD_CHOICE_JA,
  en: HELP_MIDI_KEYBOARD_CHOICE_EN,
  de: HELP_MIDI_KEYBOARD_CHOICE_DE,
  fr: HELP_MIDI_KEYBOARD_CHOICE_FR,
  ko: HELP_MIDI_KEYBOARD_CHOICE_KO,
  'zh-Hant': HELP_MIDI_KEYBOARD_CHOICE_ZH_HANT,
  it: HELP_MIDI_KEYBOARD_CHOICE_IT,
  es: HELP_MIDI_KEYBOARD_CHOICE_ES,
};

export const getHelpIosMidiCopy = (locale: HelpLocale): HelpIosMidiCopy =>
  HELP_IOS_MIDI_COPY[locale] ?? HELP_IOS_MIDI_COPY.en;

export const getHelpMidiKeyboardChoiceCopy = (locale: HelpLocale): HelpMidiKeyboardChoiceCopy =>
  HELP_MIDI_KEYBOARD_CHOICE_COPY[locale] ?? HELP_MIDI_KEYBOARD_CHOICE_COPY.en;
