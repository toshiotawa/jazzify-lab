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
    'Comment connecter un clavier MIDI à Jazzify sur iPhone ou iPad. Étapes de connexion USB Type-C et Lightning et conseils pratiques.',
  backButtonLabel: '← 뒤로',
  backButtonAria: '이전 페이지로 돌아가기',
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
        { keyword: 'cable USB-C vers USB-B', linkLabel: 'Amazon에서 검색' },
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
        { keyword: 'cable USB-C vers USB-B', linkLabel: 'Amazon에서 검색' },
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
  midiChoiceLinkLabel: 'MIDI 키보드 고르기',
  midiChoiceLinkSuffix: '.',
  contactLinkLabel: 'Formulaire de contact',
};

const HELP_IOS_MIDI_IT: HelpIosMidiCopy = {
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

const HELP_MIDI_KEYBOARD_CHOICE_IT: HelpMidiKeyboardChoiceCopy = {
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
    'Comment choisir un clavier MIDI pour Jazzify. Claviers compacts ou grand format, modèles de référence et conseils d’achat.',
  backButtonLabel: '← 뒤로',
  backButtonAria: '이전 페이지로 돌아가기',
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
      amazonSearch: { keyword: 'Keystation Mini 32', linkLabel: 'Amazon에서 보기' },
    },
    {
      badge: 'Meilleur choix par défaut',
      title: 'Keystation 61 MK3',
      imageAlt: 'Visuel Keystation 61 MK3',
      body: 'La taille la plus équilibrée pour travailler les accords et le jeu à deux mains dans Jazzify. Une valeur sûre si vous hésitez.',
      amazonSearch: { keyword: 'Keystation 61 MK3', linkLabel: 'Amazon에서 보기' },
    },
    {
      badge: 'Tessiture complète / polyvalent',
      title: 'Keystation 88 MK3',
      imageAlt: 'Visuel Keystation 88 MK3',
      body: 'Les 88 touches complètes pour des voicings larges à deux mains et des repères identiques au piano acoustique — également très pratique avec un DAW.',
      amazonSearch: { keyword: 'Keystation 88 MK3', linkLabel: 'Amazon에서 보기' },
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

const HELP_IOS_MIDI_ZH_HANT: HelpIosMidiCopy = {
  ...HELP_IOS_MIDI_EN,
  pageTitle: '在 iPhone / iPad 上使用 MIDI 裝置',
  helmetTitle: 'iPhone / iPad MIDI — Jazzify',
  seoDescription:
    '如何在 iPhone 或 iPad 上將 MIDI 鍵盤連接到 Jazzify。USB Type-C 與 Lightning 連線步驟與技巧。',
  backButtonLabel: '← 返回',
  backButtonAria: '返回上一頁',
  contactLinkLabel: '聯絡表單',
};

const HELP_MIDI_KEYBOARD_CHOICE_ZH_HANT: HelpMidiKeyboardChoiceCopy = {
  ...HELP_MIDI_KEYBOARD_CHOICE_EN,
  pageTitle: '如何挑選 MIDI 鍵盤',
  helmetTitle: 'MIDI 鍵盤選購 — Jazzify',
  backButtonLabel: '← 返回',
  backButtonAria: '返回上一頁',
};

const HELP_IOS_MIDI_ES: HelpIosMidiCopy = {
  ...HELP_IOS_MIDI_FR,
  pageTitle: 'MIDI en iPhone / iPad',
  helmetTitle: 'MIDI en iPhone / iPad — Jazzify',
  backButtonLabel: '← Volver',
  backButtonAria: 'Volver a la página anterior',
};

const HELP_MIDI_KEYBOARD_CHOICE_ES: HelpMidiKeyboardChoiceCopy = {
  ...HELP_MIDI_KEYBOARD_CHOICE_FR,
  pageTitle: 'Elegir un teclado MIDI',
  helmetTitle: 'Elegir un teclado MIDI — Jazzify',
  backButtonLabel: '← Volver',
  backButtonAria: 'Volver a la página anterior',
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
