import type {
  SurvivalTutorialScriptPayloadV3,
  SurvivalTutorialV3DemoChordEvent,
} from './survivalTutorialV3ScriptTypes';
import {
  DROP2_IIVI_ABA_DEMO_BGM_URL_EN,
  DROP2_IIVI_ABA_DEMO_BGM_URL_JA,
} from './buildDrop2IIVIABADemoScript';

/**
 * Block2 Quest1 (Key of C & F) — B-A-B フォームの Drop2 II-V-I デモ。
 * ABA デモと同じ BGM 尺に合わせ、BAB 形（最低音が 3rd / 7th / 7th）を見せる。
 */
const VOICING = {
  dm7Bab: {
    name: 'Dm7',
    voicing: [53, 60, 64, 69] as const,
    voicingNames: ['F3', 'C4', 'E4', 'A4'] as const,
    voicing_staves: [2, 1, 1, 1] as const,
    keyFifths: 0,
  },
  g7Bab: {
    name: 'G7',
    voicing: [53, 59, 64, 69] as const,
    voicingNames: ['F3', 'B3', 'E4', 'A4'] as const,
    voicing_staves: [2, 1, 1, 1] as const,
    keyFifths: 0,
  },
  cm7Bab: {
    name: 'CM7',
    voicing: [52, 59, 62, 67] as const,
    voicingNames: ['E3', 'B3', 'D4', 'G4'] as const,
    voicing_staves: [2, 1, 1, 1] as const,
    keyFifths: 0,
  },
} as const;

const measureStartBeat = (measureNumber: number, beatsPerMeasure = 4): number =>
  (measureNumber - 1) * beatsPerMeasure;

const chordDefToEvent = (
  def: (typeof VOICING)[keyof typeof VOICING],
  startBeat: number,
  durationBeats: number,
  measureNumber: number,
): SurvivalTutorialV3DemoChordEvent => ({
  startBeat,
  durationBeats,
  chordName: def.name,
  voicing: [...def.voicing],
  voicingNames: [...def.voicingNames],
  voicing_staves: [...def.voicing_staves],
  measureNumber,
  keyFifths: def.keyFifths,
});

const restMeasureEvent = (
  measureNumber: number,
  beatsPerMeasure = 4,
): SurvivalTutorialV3DemoChordEvent => ({
  startBeat: measureStartBeat(measureNumber, beatsPerMeasure),
  durationBeats: beatsPerMeasure,
  chordName: '',
  voicing: [],
  measureNumber,
  keyFifths: 0,
});

/** Block2 Quest1 (Key of C & F) サバイバルデモプレイ台本（B-A-B）。 */
export const buildDrop2IIVIBABDemoScript = (): SurvivalTutorialScriptPayloadV3 => ({
  version: 3,

  ui: {
    hidePlayerHpBar: true,
    hideSettingsButton: true,
    hideBackButton: true,
    hideMidiToggle: true,
    showExitButton: true,
    playerInvincible: true,
    disableEnemyAttacks: true,
    keyboardHintsDefault: true,
  },

  content: {},

  scenes: [
    {
      type: 'demo_play',
      bpm: 100,
      beatsPerMeasure: 4,
      keyFifths: 0,
      audio: {
        url_ja: DROP2_IIVI_ABA_DEMO_BGM_URL_JA,
        url_en: DROP2_IIVI_ABA_DEMO_BGM_URL_EN,
        volume: 0.28,
      },

      introLines: [
        {
          ja: 'ブロック2じゃ。同じ Key of C & F でも、形が変わるぞい。',
          de: "Das ist Block 2. Gleiche Tonart C & F, aber die Form ändert sich.",
          fr: "Voici le Bloc 2. Même tonalité de Do & Fa, mais la forme change.",
          ko: "블록 2다. 같은 Key of C & F라도 형태가 달라진다네.",
          'zh-Hant': "這是第 2 區塊。同樣是 Key of C & F，但形狀不同喔。",
          it: "Questo è il Blocco 2. Stessa tonalità di Do & Fa, ma cambia la forma.",
          es: "Este es el Bloque 2. Misma tonalidad de Do & Fa, pero cambia la forma.",
          en: 'This is Block 2. Same Key of C and F, but the shape changes.',
          speaker: 'jajii',
        },
        {
          ja: 'B-A-B フォーム？',
          de: "B-A-B-Form?",
          fr: "Forme B-A-B ?",
          ko: "B-A-B 폼?",
          'zh-Hant': "B-A-B 形式？",
          it: "Forma B-A-B?",
          es: "¿Forma B-A-B?",
          en: 'B-A-B form?',
          speaker: 'fai',
        },
        {
          ja: 'そうじゃ。A-B-A とは最低音の並びが違う。Dm7 は F、G7 も F、CM7 は E から始まる。',
          de: "Genau. Anders als bei A-B-A unterscheiden sich die tiefsten Töne. Dm7 beginnt mit F, G7 mit F, CM7 mit E.",
          fr: "Oui. Contrairement à A-B-A, les notes graves diffèrent. Dm7 commence sur Fa, G7 sur Fa, CM7 sur Mi.",
          ko: "그래. A-B-A와는 최저음 배열이 다르다. Dm7은 F, G7도 F, CM7은 E부터 시작하지.",
          'zh-Hant': "沒錯。和 A-B-A 的最低音排列不同。Dm7 從 F、G7 也是 F、CM7 從 E 開始。",
          it: "Sì. Diversamente da A-B-A, cambiano le note più basse. Dm7 parte da Fa, G7 da Fa, CM7 da Mi.",
          es: "Sí. A diferencia de A-B-A, las notas graves cambian. Dm7 empieza en Fa, G7 en Fa y CM7 en Mi.",
          en: 'Yes. Unlike A-B-A, the bottom notes differ. Dm7 starts on F, G7 on F, CM7 on E.',
          speaker: 'jajii',
        },
      ],

      chords: [
        chordDefToEvent(VOICING.dm7Bab, measureStartBeat(1), 4, 1),
        chordDefToEvent(VOICING.g7Bab, measureStartBeat(2), 4, 2),
        chordDefToEvent(VOICING.cm7Bab, measureStartBeat(3), 4, 3),
        restMeasureEvent(4),

        chordDefToEvent(VOICING.dm7Bab, measureStartBeat(5), 4, 5),
        chordDefToEvent(VOICING.g7Bab, measureStartBeat(6), 4, 6),
        chordDefToEvent(VOICING.cm7Bab, measureStartBeat(7), 4, 7),
        restMeasureEvent(8),

        chordDefToEvent(VOICING.dm7Bab, measureStartBeat(9), 2, 9),
        chordDefToEvent(VOICING.g7Bab, measureStartBeat(9) + 2, 2, 9),
        chordDefToEvent(VOICING.cm7Bab, measureStartBeat(10), 4, 10),
        restMeasureEvent(11),

        chordDefToEvent(VOICING.dm7Bab, measureStartBeat(12), 2, 12),
        chordDefToEvent(VOICING.g7Bab, measureStartBeat(12) + 2, 2, 12),
        chordDefToEvent(VOICING.cm7Bab, measureStartBeat(13), 4, 13),
        restMeasureEvent(14),

        chordDefToEvent(VOICING.dm7Bab, measureStartBeat(15), 4, 15),
        chordDefToEvent(VOICING.g7Bab, measureStartBeat(16), 4, 16),
        chordDefToEvent(VOICING.cm7Bab, measureStartBeat(17), 4, 17),
        restMeasureEvent(18),

        chordDefToEvent(VOICING.dm7Bab, measureStartBeat(19), 2, 19),
        chordDefToEvent(VOICING.g7Bab, measureStartBeat(19) + 2, 2, 19),
        chordDefToEvent(VOICING.cm7Bab, measureStartBeat(20), 4, 20),
        restMeasureEvent(21),

        chordDefToEvent(VOICING.dm7Bab, measureStartBeat(22), 4, 22),
        chordDefToEvent(VOICING.g7Bab, measureStartBeat(23), 4, 23),
        chordDefToEvent(VOICING.cm7Bab, measureStartBeat(24), 4, 24),
        restMeasureEvent(25),

        chordDefToEvent(VOICING.dm7Bab, measureStartBeat(26), 2, 26),
        chordDefToEvent(VOICING.g7Bab, measureStartBeat(26) + 2, 2, 26),
        chordDefToEvent(VOICING.cm7Bab, measureStartBeat(27), 4, 27),
        chordDefToEvent(VOICING.dm7Bab, measureStartBeat(28), 2, 28),
        chordDefToEvent(VOICING.g7Bab, measureStartBeat(28) + 2, 2, 28),
        chordDefToEvent(VOICING.cm7Bab, measureStartBeat(29), 4, 29),
        chordDefToEvent(VOICING.dm7Bab, measureStartBeat(30), 2, 30),
        chordDefToEvent(VOICING.g7Bab, measureStartBeat(30) + 2, 2, 30),
        chordDefToEvent(VOICING.cm7Bab, measureStartBeat(31), 4, 31),
      ],

      lines: [
        {
          ja: 'これが B-A-B の Dm7 じゃ。最低音は F3。',
          de: "Das ist B-A-B Dm7. Der tiefste Ton ist F3.",
          fr: "Voici Dm7 en B-A-B. La note la plus grave est F3.",
          ko: "이것이 B-A-B의 Dm7이다. 최저음은 F3.",
          'zh-Hant': "這就是 B-A-B 的 Dm7，最低音是 F3。",
          it: "Questo è Dm7 in B-A-B. La nota più bassa è F3.",
          es: "Este es Dm7 en B-A-B. La nota más grave es F3.",
          en: 'This is B-A-B Dm7. The bottom note is F3.',
          speaker: 'jajii',
          startBeat: measureStartBeat(1),
          durationBeats: 4,
        },
        {
          ja: 'G7。左手の F はキープ、右手の中の音が動く。',
          de: "G7. Halte das F links; die inneren Töne rechts bewegen sich.",
          fr: "G7. Garde le Fa à gauche ; les voix intérieures à droite bougent.",
          ko: "G7. 왼손 F는 유지하고 오른손 안쪽 음이 움직인다.",
          'zh-Hant': "G7。左手保持 F，右手裡面的音移動。",
          it: "G7. Mantieni il Fa a sinistra; si muovono le voci interne a destra.",
          es: "G7. Mantén el Fa en la izquierda; las voces internas derechas se mueven.",
          en: 'G7. Keep the left-hand F; inner right-hand tones move.',
          speaker: 'jajii',
          startBeat: measureStartBeat(2),
          durationBeats: 4,
        },
        {
          ja: 'CM7。左手が半音下がって E になる。',
          de: "CM7. Die linke Hand fällt einen Halbton auf E.",
          fr: "CM7. La main gauche descend d'un demi-ton sur Mi.",
          ko: "CM7. 왼손이 반음 내려가 E가 된다.",
          'zh-Hant': "CM7。左手降半音變成 E。",
          it: "CM7. La mano sinistra scende di un semitono a Mi.",
          es: "CM7. La mano izquierda baja medio tono a Mi.",
          en: 'CM7. The left hand drops a half step to E.',
          speaker: 'jajii',
          startBeat: measureStartBeat(3),
          durationBeats: 4,
        },
        {
          ja: 'ブロック1の A-B-A と最低音が違うのをよく見るんじゃ。',
          de: "Achte darauf, wie sich die tiefsten Töne von Block 1 (A-B-A) unterscheiden.",
          fr: "Observe bien comment les notes graves diffèrent du Bloc 1 (A-B-A).",
          ko: "블록 1의 A-B-A와 최저음이 다른 점을 잘 보아라.",
          'zh-Hant': "仔細看和第 1 區塊 A-B-A 的最低音有什麼不同。",
          it: "Nota come le note più basse siano diverse dal Blocco 1 (A-B-A).",
          es: "Fíjate en cómo cambian las notas graves respecto al Bloque 1 (A-B-A).",
          en: 'Notice how the bottom notes differ from Block 1 A-B-A.',
          speaker: 'jajii',
          startBeat: measureStartBeat(5),
          durationBeats: 8,
        },
        {
          ja: 'Dm7 → G7 → CM7。この3つを耳と手に覚えろ。',
          de: "Dm7 → G7 → CM7. Präge dir diese drei mit Ohr und Hand ein.",
          fr: "Dm7 → G7 → CM7. Mémorise ces trois accords avec l'oreille et les mains.",
          ko: "Dm7 → G7 → CM7. 이 3개를 귀와 손으로 외워라.",
          'zh-Hant': "Dm7 → G7 → CM7。用耳朵和雙手記住這三個。",
          it: "Dm7 → G7 → CM7. Memorizza questi tre con orecchio e mani.",
          es: "Dm7 → G7 → CM7. Memoriza estos tres con el oído y las manos.",
          en: 'Dm7 to G7 to CM7. Memorize these three with ears and hands.',
          speaker: 'jajii',
          startBeat: measureStartBeat(9),
          durationBeats: 8,
        },
        {
          ja: 'もう一度。最低音 F → F → E じゃ。',
          de: "Noch einmal. Tiefste Töne: F → F → E.",
          fr: "Encore. Notes graves : Fa → Fa → Mi.",
          ko: "한 번 더. 최저음 F → F → E다.",
          'zh-Hant': "再一次。最低音是 F → F → E。",
          it: "Di nuovo. Note più basse: Fa → Fa → Mi.",
          es: "Otra vez. Notas graves: Fa → Fa → Mi.",
          en: 'Again. Bottom notes: F, F, then E.',
          speaker: 'fai',
          startBeat: measureStartBeat(15),
          durationBeats: 8,
        },
        {
          ja: 'バトルではこの B-A-B 形で弾くのじゃ。A-B-A と混ぜるなよ。',
          de: "Spiele im Kampf diese B-A-B-Form. Verwechsle sie nicht mit A-B-A.",
          fr: "En combat, joue cette forme B-A-B. Ne la mélange pas avec A-B-A.",
          ko: "배틀에서는 이 B-A-B 형태로 쳐라. A-B-A와 섞지 마.",
          'zh-Hant': "戰鬥中要用這個 B-A-B 形狀彈奏，別和 A-B-A 混在一起了。",
          it: "In battaglia suona questa forma B-A-B. Non mescolarla con A-B-A.",
          es: "En batalla toca esta forma B-A-B. No la mezcles con A-B-A.",
          en: 'In battle, play this B-A-B shape. Do not mix it with A-B-A.',
          speaker: 'jajii',
          startBeat: measureStartBeat(22),
          durationBeats: 8,
        },
        {
          ja: '最後にもう一回。形を焼きつけるんじゃ。',
          de: "Ein letztes Mal. Brenn dir die Form ein.",
          fr: "Une dernière fois. Grave bien la forme.",
          ko: "마지막으로 한 번 더. 형태를 새겨라.",
          'zh-Hant': "最後再一次，把形狀深深記住。",
          it: "Un'ultima volta. Imprimi bene la forma.",
          es: "Una última vez. Grábate bien la forma.",
          en: 'One last time. Burn the shape in.',
          speaker: 'jajii',
          startBeat: measureStartBeat(26),
          durationBeats: 8,
        },
        {
          ja: 'よし。クイズとバトルで確かめるぞい。',
          de: "Gut. Prüfe es im Quiz und im Kampf.",
          fr: "Bien. Vérifie-le dans le quiz et le combat.",
          ko: "좋아. 퀴즈와 배틀로 확인하자.",
          'zh-Hant': "很好。用測驗和戰鬥來確認吧。",
          it: "Bene. Verificalo nel quiz e in battaglia.",
          es: "Bien. Compruébalo en el cuestionario y en la batalla.",
          en: 'Good. Confirm it in the quiz and battle.',
          speaker: 'jajii',
          startBeat: measureStartBeat(30),
          durationBeats: 4,
        },
      ],
    },

    { type: 'finish' },
  ],

  finish: { showCta: true },
});
