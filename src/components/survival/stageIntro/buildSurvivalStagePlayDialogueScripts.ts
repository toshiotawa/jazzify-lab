import type { SurvivalMapCategory } from '@/platform/supabaseSurvival';
import type { SurvivalStageIntroScript } from './survivalStageIntroScriptTypes';

/** 開発者テスト: basic 9901（DB 未適用時のフォールバック）。 */
const DEV_DUAL_DIALOGUE: SurvivalStageIntroScript = {
  lineDurationSeconds: 4,
  lines: [
    {
      atSeconds: 2,
      speaker: 'fai',
      text: {
        ja: 'やあ、ファイだよ。2人でしゃべるテストだね。',
        en: "Hey, it's Fai. This is a two-character dialogue test.",
        de: 'Hey, ich bin Fai. Das ist ein Dialogtest für zwei Figuren.',
        fr: "Salut, c'est Fai. C'est un test de dialogue à deux personnages.",
        ko: '안녕, 파이라고 해. 둘이서 대화하는 테스트네.',
        'zh-Hant': '嗨，我是 Fai。這是兩人對話測試喔。',
        it: 'Ehi, sono Fai. Questo è un test di dialogo tra due personaggi.',
        es: 'Hola, soy Fai. Esta es una prueba de diálogo entre dos personajes.',
      },
    },
    {
      atSeconds: 6,
      speaker: 'jajii',
      text: {
        ja: 'わしはジャ爺じゃ。吹き出しは細めで頭の上じゃ。',
        en: "I'm Old Man Jajii. My bubble is narrower, above my head.",
        de: 'Ich bin der alte Jajii. Meine Sprechblase ist schmaler, über meinem Kopf.',
        fr: 'Je suis le vieux Jajii. Ma bulle est plus étroite, au-dessus de ma tête.',
        ko: '나는 자지이 할아버지라네. 말풍선이 좁고 머리 위에 뜨지.',
        'zh-Hant': '老夫是賈爺。對話框比較窄，會出現在頭上喔。',
        it: 'Sono il vecchio Jajii. La mia nuvoletta è più stretta, sopra la mia testa.',
        es: 'Soy el viejo Jajii. Mi globo es más estrecho y sale sobre mi cabeza.',
      },
    },
    {
      atSeconds: 10,
      speaker: 'fai',
      text: {
        ja: 'ジャ爺が歩き回ると、吹き出しもついてくるよ。',
        en: 'When Jajii drifts around, the bubble follows him.',
        de: 'Wenn Jajii herumwandert, folgt ihm die Sprechblase.',
        fr: 'Quand Jajii se déplace, sa bulle le suit.',
        ko: '자지이 할아버지가 돌아다니면 말풍선도 따라와.',
        'zh-Hant': '賈爺走來走去的時候，對話框也會跟著移動喔。',
        it: 'Quando Jajii si sposta, la nuvoletta lo segue.',
        es: 'Cuando Jajii camina, el globo lo sigue.',
      },
    },
    {
      atSeconds: 14,
      speaker: 'jajii',
      text: {
        ja: 'ほほう、バッチリじゃな。では戦いも続けるかのう。',
        en: 'Ho ho, looks good. Shall we keep fighting, then?',
        de: 'Hoho, sieht gut aus. Wollen wir dann weiterkämpfen?',
        fr: 'Ho ho, parfait ! On continue le combat, alors ?',
        ko: '호호, 완벽하구먼. 그럼 계속 싸워 볼까나.',
        'zh-Hant': '呵呵，非常順利呢。那我們就繼續戰鬥吧。',
        it: 'Oh oh, perfetto! Continuiamo a combattere, allora?',
        es: 'Jo, jo, ¡se ve muy bien! ¿Seguimos luchando entonces?',
      },
    },
  ],
};

export const buildBundledSurvivalStagePlayDialogue = (
  mapCategory: SurvivalMapCategory,
  stageNumber: number,
): SurvivalStageIntroScript | null => {
  if (mapCategory === 'basic' && stageNumber === 9901) {
    return DEV_DUAL_DIALOGUE;
  }
  return null;
};
