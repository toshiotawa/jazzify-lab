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

export const AMS_22_JA: AudioInterfaceCopy = {
  title: 'ギター・ベースを直接つなぐ／外部マイクを使う',
  intro: 'オーディオインターフェースを使うと、出力端子のあるギターやベースを直接つないだり、外部マイクを楽器の近くに置いたりできます。',
  setup: 'ZOOM AMS-22は、USB-C搭載のiPhoneに直結して外部電源なしで使えた例があります。端末や接続環境によっては、DC 5V端子への給電が必要です。楽器やマイクはMIC/GUITAR端子に、3.5 mmのイヤホンはヘッドホン端子に接続し、LOOPBACKをOFFにします。',
  label: 'ZOOM AMS-22を公式サイトで見る',
  url: 'https://zoomcorp.com/ja/jp/audio-interface/audio-interfaces/ams-series/',
};

export const AMS_22_EN: AudioInterfaceCopy = {
  title: 'Connecting a guitar, bass or external mic',
  intro: 'An audio interface lets you plug in a guitar or bass with an output jack or place an external mic close to your instrument.',
  setup: 'The ZOOM AMS-22 worked without external power in a test with a USB-C iPhone. Depending on your device and setup, you may need to supply power through the DC 5V port. Plug your instrument or mic into MIC/GUITAR, connect 3.5 mm headphones to the headphone jack and turn LOOPBACK off.',
  label: 'View the AMS-22 at ZOOM',
  url: 'https://zoomcorp.com/en/us/audio-interface/audio-interfaces/ams-series/',
};
