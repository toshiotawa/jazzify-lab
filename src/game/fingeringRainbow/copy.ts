import { balloonLocale } from '../balloonLongTone/copy';

export type RainbowLocale = 'ja' | 'en';

export interface RainbowCopy {
  title: string;
  staff: string;
  start: string;
  pause: string;
  close: string;
  settings: string;
  resume: string;
  finish: string;
  next: string;
  retry: string;
  share: string;
  promoTitle: string;
  promoBody: string;
  promoOpen: string;
  promoLater: string;
  promoHref: string;
  challenge: string;
  practice: string;
  live: string;
  loadFailed: string;
  displayFailed: string;
  loading: string;
  playHint: string;
  resultHigh: string;
  resultMid: string;
  resultLow: string;
  resultNone: string;
  made: string;
  total: string;
  shareText: string;
  groups: Record<string, string>;
}

const JA: RainbowCopy = {
  title: '運指・レインボウ',
  staff: 'お題の譜面',
  start: 'スタート',
  pause: '一時停止',
  close: '閉じる',
  settings: '設定',
  resume: '再開',
  finish: '終了する',
  next: '次へ',
  retry: 'もう一度',
  share: 'シェアする',
  promoTitle: 'Jazzify で練習を続けよう',
  promoBody: '12キーのメジャースケールで、フルートの運指を練習できます。',
  promoOpen: 'Jazzifyへ',
  promoLater: 'あとで',
  promoHref: 'https://jazzify.jp/?utm_source=rainbow_demo&utm_medium=web&utm_campaign=fingering_rainbow',
  challenge: '60秒チャレンジ',
  practice: '練習',
  live: '本番',
  loadFailed: 'フルートの音を読み込めませんでした。再試行してください。',
  displayFailed: 'この画面を表示できません。別のブラウザで開いてください。',
  loading: '音を準備中…',
  playHint: '光ったキィをすべて押す',
  resultHigh: '虹の名人！',
  resultMid: 'きれいな虹！',
  resultLow: '虹がかかった！',
  resultNone: 'まずはひとつ！',
  made: 'かけた虹',
  total: '個',
  shareText: '運指・レインボウで虹を{score}個かけました！ #Jazzify https://jazzify.jp/games/rainbow/',
  groups: {
    demo: 'Cメジャー',
    cfbbeb: 'C / F / B♭ / E♭',
    abdbgbb: 'A♭ / D♭ / G♭ / B',
    eadg: 'E / A / D / G',
  },
};

const EN: RainbowCopy = {
  title: 'Fingering Rainbow',
  staff: 'Target staff',
  start: 'Start',
  pause: 'Pause',
  close: 'Close',
  settings: 'Settings',
  resume: 'Resume',
  finish: 'Finish',
  next: 'Next',
  retry: 'Try again',
  share: 'Share',
  promoTitle: 'Keep practicing with Jazzify',
  promoBody: 'Practice flute fingerings with major scales in 12 keys.',
  promoOpen: 'Go to Jazzify',
  promoLater: 'Later',
  promoHref: 'https://en.jazzify.jp/?utm_source=rainbow_demo&utm_medium=web&utm_campaign=fingering_rainbow',
  challenge: '60-second challenge',
  practice: 'Practice',
  live: 'Scored',
  loadFailed: 'Could not load the flute sounds. Try again.',
  displayFailed: 'This screen cannot be shown. Try another browser.',
  loading: 'Preparing sounds…',
  playHint: 'Press every glowing key',
  resultHigh: 'Rainbow master!',
  resultMid: 'A beautiful rainbow!',
  resultLow: 'A rainbow appeared!',
  resultNone: 'Start with one rainbow!',
  made: 'Rainbows made',
  total: '',
  shareText: 'I made {score} rainbows in Fingering Rainbow! #Jazzify https://jazzify.jp/games/rainbow/',
  groups: {
    demo: 'C major',
    cfbbeb: 'C / F / B♭ / E♭',
    abdbgbb: 'A♭ / D♭ / G♭ / B',
    eadg: 'E / A / D / G',
  },
};

export const rainbowLocale = (language: string): RainbowLocale => balloonLocale(language);

export const rainbowCopy = (locale: RainbowLocale): RainbowCopy => (locale === 'ja' ? JA : EN);

export const formatShare = (copy: RainbowCopy, score: number): string =>
  copy.shareText.replace('{score}', String(score));
