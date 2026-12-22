export const HELP_IOS_MIDI_PATH = '/help/ios-midi';
export const HELP_MIDI_KEYBOARD_CHOICE_PATH = '/help/midi-keyboard-choice';

export const JAZZIFY_X_URL = 'https://x.com/jazz_ad_lib';
export const JAZZIFY_VIRAL_TWEET_URL =
  'https://x.com/jazz_ad_lib/status/2073037093237035255';
export const JAZZIFY_INSTAGRAM_URL = 'https://www.instagram.com/toshio_jazzpiano/';
export const JAZZIFY_YOUTUBE_CHANNEL_URL = 'https://www.youtube.com/@jazzswampradio';

/** ジャズ沼ラジオのコードラン紹介回。冒頭の挨拶を飛ばして本題から再生する */
export const CHORD_RUN_VIDEO_ID = '0iAvq5dAK40';
export const CHORD_RUN_VIDEO_START_SECONDS = 8;

/** ジャズ沼ラジオの6音スケール紹介回（日本語LPのみ） */
export const SIX_NOTE_SCALE_VIDEO_ID = 'ybl4HUBqEVQ';
export const SIX_NOTE_SCALE_VIDEO_START_SECONDS = 0;

export const EARPODS_JA = {
  note: '一部の課題では、スピーカーから流れる伴奏やお手本を演奏と誤認識しないよう、イヤホンが必要です。USB-C端子のあるiPhoneには、マイク付きの有線イヤホンがおすすめです。',
  label: 'Apple EarPods（USB-C）を見る',
  url: 'https://www.apple.com/jp/shop/product/myqy3fe/a/earpodsusb-c',
};

export const EARPODS_EN = {
  note: 'Some exercises require headphones so Jazzify won’t mistake the backing track or demo for your playing. For an iPhone with USB-C, we recommend wired earbuds with a built-in mic.',
  label: 'View EarPods (USB-C) at Apple',
  url: 'https://www.apple.com/shop/product/myqy3am/a/earpods-usb-c',
};

export interface AudioInterfaceCopy {
  title: string;
  intro: string;
  setup: string;
  label: string;
  url: string;
}

export const AMS_24_JA: AudioInterfaceCopy = {
  title: 'ギター・ベースを直接つなぐ／外部マイクを使う',
  intro: 'オーディオインターフェースを使うと、出力端子のあるギターやベースを直接つないだり、外部マイクを楽器の近くに置いたりできます。',
  setup: 'ZOOM AMS-24の場合、iPhoneやiPadに接続する前に単3電池2本または外部電源で起動します。MUSICモードでLOOPBACKをOFFにし、3.5 mmのイヤホンをヘッドホン端子Aに接続します。楽器をINPUT 1につないだら、Jazzifyでも「入力1」を選びます。',
  label: 'ZOOM AMS-24を公式サイトで見る',
  url: 'https://zoomcorp.com/ja/jp/audio-interface/audio-interfaces/ams-series/',
};

export const AMS_24_EN: AudioInterfaceCopy = {
  title: 'Connecting a guitar, bass or external mic',
  intro: 'An audio interface lets you plug in a guitar or bass with an output jack or place an external mic close to your instrument.',
  setup: 'For example, power the ZOOM AMS-24 with two AA batteries or an external supply before connecting it to an iPhone or iPad. Select MUSIC, switch LOOPBACK off and plug 3.5 mm headphones into headphone jack A. If you use INPUT 1, select Input 1 in Jazzify.',
  label: 'View the AMS-24 at ZOOM',
  url: 'https://zoomcorp.com/en/us/audio-interface/audio-interfaces/ams-series/',
};
