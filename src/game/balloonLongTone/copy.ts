type BalloonLocale = 'ja' | 'en';

interface BalloonCopy {
  title: string;
  pause: string;
  staff: string;
  listen: string;
  start: string;
  permit: string;
  gameStart: string;
  inputVoice: string;
  inputTouch: string;
  micHelpTitle: string;
  micHelp1: string;
  micHelp2: string;
  micTest: string;
  micPrompt: string;
  micHeard: string;
  close: string;
  settings: string;
  instrument: string;
  transpose: string;
  octaves: string;
  resume: string;
  finish: string;
  inflated: string;
  next: string;
  retry: string;
  share: string;
  promoHref: string;
  challenge: string;
  practice: string;
  live: string;
  emptyRange: string;
  writtenRange: string;
  concertRange: string;
  concertKey: string;
  micPreparing: string;
  micUnavailable: string;
  micDenied: string;
  micFailed: string;
  micLost: string;
  displayFailed: string;
  noNotes: string;
  keep: string;
  match: string;
  done: string;
  rainbow: string;
  resultHigh: string;
  resultMid: string;
  resultLow: string;
  resultNone: string;
  total: string;
  shareText: string;
  demoHeadline: string;
  demoShare: string;
  demoBody1: string;
  demoBody2: string;
  demoBody3: string;
  demoCta: string;
  transposeLabels: Record<string, string>;
  instruments: Record<string, string>;
}

const JA: BalloonCopy = {
  title: '風船ロングトーン',
  pause: '一時停止',
  staff: 'お題の音符',
  listen: 'お題の音を聴く',
  start: 'マイクでスタート',
  permit: 'マイクを許可する',
  gameStart: 'ゲームスタート',
  inputVoice: 'マイク',
  inputTouch: '画面タッチ',
  micHelpTitle: 'マイク入力がうまく認識されない方へ',
  micHelp1: '1. 楽器の音を、端末のマイク部分に向けてください。',
  micHelp2: '2. 外付けマイクや、マイク付きの有線イヤホンもおすすめです。',
  micTest: 'マイクテスト',
  micPrompt: '何かひとつ音を出してみましょう！',
  micHeard: '✓ 認識できました！',
  close: '閉じる',
  settings: '設定',
  instrument: '楽器',
  transpose: '移調',
  octaves: 'オクターブ違い',
  resume: '再開',
  finish: '終了する',
  inflated: 'ふくらませた風船',
  next: '次へ',
  retry: 'もう一度',
  share: 'シェアする',
  promoHref: 'https://jazzify.jp/?utm_source=balloon_demo&utm_medium=web&utm_campaign=balloon_long_tone',
  challenge: '60秒チャレンジ',
  practice: '練習',
  live: '本番',
  emptyRange: '音域内に出題できる音がありません',
  writtenRange: '〜',
  concertRange: '実音',
  concertKey: 'メジャー',
  micPreparing: 'マイクを準備中…',
  micUnavailable: 'マイクに対応したブラウザでHTTPSから開いてください。',
  micDenied: 'マイクへのアクセスを許可して再試行してください。',
  micFailed: 'マイクを開始できません。接続を確認してください。',
  micLost: 'マイクの接続が切れました。再接続してください。',
  displayFailed: 'この画面を表示できません。別のブラウザで開いてください。',
  noNotes: '出題する音がありません。課題の設定を確認してください。',
  keep: 'そのままキープ！',
  match: '音を合わせよう',
  done: 'できた！',
  rainbow: '虹色の風船！',
  resultHigh: 'よっ風船大職人！',
  resultMid: 'いい響き！空まで届け！',
  resultLow: '風船がふくらんだ！',
  resultNone: 'まずは青をひとつ！',
  total: '個',
  shareText: '風船ロングトーンで風船を{score}個ふくらませました！ #Jazzify https://jazzify.jp/games/balloon/',
  demoHeadline: '🎈 風船を{score}個ふくらませました！',
  demoShare: 'Xでシェア',
  demoBody1: 'その一音から、いつかアドリブが始まる。',
  demoBody2: '音を伸ばす。リズムを変える。フレーズを覚える。自分の音楽になる。',
  demoBody3: 'あなたの楽器で、ジャズを自由に演奏できるように。',
  demoCta: 'ジャズに挑戦する',
  transposeLabels: {
    '0': 'C管',
    '-2': 'B♭管',
    '-9': 'E♭管',
    '-7': 'F管',
    '-14': 'B♭管（テナー）',
    '3': 'E♭管（高音）',
    '-21': 'E♭管（バリトン）',
    '-12': 'C管（低音）',
    '-5': 'G管',
    '5': 'F管（高音）',
    '7': 'G管（高音）',
    '12': 'C管（高音）',
  },
  instruments: {
    piano: 'ピアノ / キーボード',
    concert_melody: '単音楽器（コンサートキー）',
    flute: 'フルート',
    oboe: 'オーボエ',
    violin: 'ヴァイオリン',
    guitar: 'ギター',
    ukulele: 'ウクレレ',
    trumpet_bb: 'トランペット in B♭',
    clarinet_bb: 'クラリネット in B♭',
    soprano_sax: 'ソプラノサックス in B♭',
    alto_sax: 'アルトサックス in E♭',
    tenor_sax: 'テナーサックス in B♭',
    baritone_sax: 'バリトンサックス in E♭',
    french_horn_f: 'ホルン in F',
    bass_clarinet_bb: 'バスクラリネット in B♭',
    trombone: 'トロンボーン',
    euphonium: 'ユーフォニアム',
    tuba: 'チューバ',
    cello: 'チェロ',
    bassoon: 'ファゴット',
    electric_bass: 'エレキベース',
    double_bass: 'コントラバス',
  },
};

const EN: BalloonCopy = {
  title: 'Balloon Long Tone',
  pause: 'Pause',
  staff: 'Target note',
  listen: 'Listen to the note',
  start: 'Start with microphone',
  permit: 'Allow microphone',
  gameStart: 'Start game',
  inputVoice: 'Microphone',
  inputTouch: 'Screen touch',
  micHelpTitle: 'If the microphone is not picking up your sound',
  micHelp1: '1. Point the instrument toward the microphone on your device.',
  micHelp2: '2. An external microphone or wired earphones with a mic can also help.',
  micTest: 'Microphone check',
  micPrompt: 'Play any one note!',
  micHeard: '✓ Recognized!',
  close: 'Close',
  settings: 'Settings',
  instrument: 'Instrument',
  transpose: 'Transposition',
  octaves: 'Allow octaves',
  resume: 'Resume',
  finish: 'Finish',
  inflated: 'Balloons inflated',
  next: 'Next',
  retry: 'Try again',
  share: 'Share',
  promoHref: 'https://en.jazzify.jp/?utm_source=balloon_demo&utm_medium=web&utm_campaign=balloon_long_tone',
  challenge: '60-second challenge',
  practice: 'Practice',
  live: 'Scored',
  emptyRange: 'No notes fit this range',
  writtenRange: '–',
  concertRange: 'Sounding',
  concertKey: 'major',
  micPreparing: 'Preparing the microphone…',
  micUnavailable: 'Open this page over HTTPS in a browser that supports the microphone.',
  micDenied: 'Allow microphone access and try again.',
  micFailed: 'Could not start the microphone. Check the connection.',
  micLost: 'The microphone disconnected. Reconnect it and try again.',
  displayFailed: 'This screen cannot be shown. Try another browser.',
  noNotes: 'There are no notes to play. Check the assignment settings.',
  keep: 'Hold it!',
  match: 'Match the pitch',
  done: 'Done!',
  rainbow: 'Rainbow balloon!',
  resultHigh: 'Balloon master!',
  resultMid: 'Nice sound — send it to the sky!',
  resultLow: 'A balloon inflated!',
  resultNone: 'Start with one blue balloon!',
  total: '',
  shareText: 'I inflated {score} balloons in Balloon Long Tone! #Jazzify https://jazzify.jp/games/balloon/',
  demoHeadline: '🎈 You inflated {score} balloons!',
  demoShare: 'Share on X',
  demoBody1: 'From that one note, improvisation can begin.',
  demoBody2: 'Hold the note. Change the rhythm. Learn a phrase. Make it your music.',
  demoBody3: 'Play jazz freely on your instrument.',
  demoCta: 'Try jazz',
  transposeLabels: {
    '0': 'C',
    '-2': 'B♭',
    '-9': 'E♭',
    '-7': 'F',
    '-14': 'B♭ tenor',
    '3': 'E♭ high',
    '-21': 'E♭ baritone',
    '-12': 'C low',
    '-5': 'G',
    '5': 'F high',
    '7': 'G high',
    '12': 'C high',
  },
  instruments: {
    piano: 'Piano / Keyboard',
    concert_melody: 'Melody (Concert key)',
    flute: 'Flute',
    oboe: 'Oboe',
    violin: 'Violin',
    guitar: 'Guitar',
    ukulele: 'Ukulele',
    trumpet_bb: 'Trumpet in B♭',
    clarinet_bb: 'Clarinet in B♭',
    soprano_sax: 'Soprano Sax in B♭',
    alto_sax: 'Alto Sax in E♭',
    tenor_sax: 'Tenor Sax in B♭',
    baritone_sax: 'Baritone Sax in E♭',
    french_horn_f: 'French Horn in F',
    bass_clarinet_bb: 'Bass Clarinet in B♭',
    trombone: 'Trombone',
    euphonium: 'Euphonium',
    tuba: 'Tuba',
    cello: 'Cello',
    bassoon: 'Bassoon',
    electric_bass: 'Electric Bass',
    double_bass: 'Double Bass',
  },
};

export const balloonLocale = (language: string): BalloonLocale =>
  language.toLowerCase().startsWith('ja') ? 'ja' : 'en';

export const balloonCopy = (locale: BalloonLocale): BalloonCopy => (locale === 'ja' ? JA : EN);

export const formatShare = (copy: BalloonCopy, score: number): string =>
  copy.shareText.replace('{score}', String(score));

export const balloonDemoHeadline = (copy: BalloonCopy, score: number): string =>
  copy.demoHeadline.replace('{score}', String(score));

export const balloonDemoShowsStory = (score: number): boolean => score >= 1;

export const balloonDemoCtaHref = (
  cta: string | null,
  origin: string,
  fallback: string,
): string => {
  if (cta === 'signup') {
    return '/signup';
  }
  if (origin.includes('jazzify')) {
    return `${origin.replace(/\/$/, '')}/?utm_source=balloon_demo&utm_medium=web&utm_campaign=balloon_long_tone`;
  }
  return fallback;
};

export const categoryLabel = (locale: BalloonLocale, category: string): string => {
  if (locale === 'en') {
    if (category === 'white') return 'No accidentals';
    if (category === 'black') return 'With accidentals';
    if (category === 'mixed') return 'Mixed';
    return category;
  }
  if (category === 'white') return '臨時記号なし';
  if (category === 'black') return '臨時記号あり';
  if (category === 'mixed') return '混合';
  return category;
};
