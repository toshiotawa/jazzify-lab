import type {
  SurvivalStageIntroMapCategory,
  SurvivalStageIntroScript,
} from './survivalStageIntroScriptTypes';
import { SURVIVAL_TUTORIAL_V3_DIALOGUE_LINE_SECONDS } from '@/components/survival/tutorial/survivalTutorialV3Constants';

const LINE_DURATION = SURVIVAL_TUTORIAL_V3_DIALOGUE_LINE_SECONDS;

/** 第一ブロック末尾ボス。各 map_category で同一文言（ユーザー指定・共通）。 */
export function buildBundledSurvivalBlockBossIntroScript(
  _category: SurvivalStageIntroMapCategory,
): SurvivalStageIntroScript {
  return {
    lineDurationSeconds: LINE_DURATION,
    lines: [
      {
        atSeconds: 2,
        text: {
          ja: 'ボス戦だよ！',
          en: "It's boss time!",
          de: 'Zeit für den Bosskampf!',
          fr: "C'est l'heure du boss !",
          ko: '보스전이야!',
          'zh-Hant': '是頭目戰喔！',
          it: 'È il momento del boss!',
          es: '¡Es la batalla contra el jefe!',
        },
      },
      {
        atSeconds: 6,
        text: {
          ja: 'ボスの予備動作をきちんと見て、避けながら弾こう！',
          en: 'Watch the boss telegraphs closely — dodge and keep playing your chords!',
          de: 'Achte genau auf die Ankündigungen des Bosses — weiche aus und spiele weiter deine Akkorde!',
          fr: 'Observe bien les signes avant-coureurs du boss : esquive et continue de jouer tes accords !',
          ko: '보스의 예비 동작을 잘 보고 피하면서 연주하자!',
          'zh-Hant': '仔細看清楚頭目的預備動作，邊閃避邊彈奏和弦吧！',
          it: 'Osserva bene i segnali del boss: schiva e continua a suonare i tuoi accordi!',
          es: 'Observa bien las señales del jefe: ¡esquiva y sigue tocando tus acordes!',
        },
      },
      {
        atSeconds: 10,
        text: {
          ja: '難しかったら前のステージに戻って復習しよう。',
          en: "If it's rough, jump back earlier and rehearse.",
          de: 'Wenn es zu schwer ist, geh zu einem früheren Stage zurück und übe noch einmal.',
          fr: "Si c'est difficile, retourne à un niveau précédent pour réviser.",
          ko: '어려우면 이전 스테이지로 돌아가 복습해 보자.',
          'zh-Hant': '如果覺得太難，就回到前面的關卡複習吧。',
          it: 'Se è difficile, torna a uno stage precedente per ripassare.',
          es: 'Si te cuesta, vuelve a una fase anterior para repasar.',
        },
      },
      {
        atSeconds: 14,
        text: {
          ja: 'MIDIキーボードでのプレイがおすすめ',
          en: 'We recommend playing with a MIDI keyboard.',
          de: 'Wir empfehlen das Spielen mit einem MIDI-Keyboard.',
          fr: 'Nous recommandons de jouer avec un clavier MIDI.',
          ko: 'MIDI 키보드로 플레이하는 것을 추천해요.',
          'zh-Hant': '建議使用 MIDI 鍵盤遊玩。',
          it: 'Consigliamo di suonare con una tastiera MIDI.',
          es: 'Recomendamos jugar con un teclado MIDI.',
        },
      },
    ],
  };
}
