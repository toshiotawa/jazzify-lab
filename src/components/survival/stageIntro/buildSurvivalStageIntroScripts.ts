import type {
  SurvivalStageIntroLine,
  SurvivalStageIntroMapCategory,
  SurvivalStageIntroScript,
} from './survivalStageIntroScriptTypes';
import { SURVIVAL_TUTORIAL_V3_DIALOGUE_LINE_SECONDS } from '@/components/survival/tutorial/survivalTutorialV3Constants';

const LINE_DURATION = SURVIVAL_TUTORIAL_V3_DIALOGUE_LINE_SECONDS;

const OPENING: SurvivalStageIntroLine = {
  atSeconds: 2,
  text: {
    ja: 'また会ったね、ファイだよ。',
    en: "Hey again — it's Fai.",
    de: 'Schön, dich wiederzusehen — ich bin Fai.',
    fr: "Content de te revoir — c'est Fai.",
    ko: '또 만났네, 파이라고 해.',
    'zh-Hant': '又見面了，我是 Fai。',
    it: 'Ehi, ci rivediamo — sono Fai.',
    es: '¡Hola de nuevo! Soy Fai.',
  },
};

const JAJII_GREETING: SurvivalStageIntroLine = {
  atSeconds: 4,
  speaker: 'jajii',
  text: {
    ja: '大魔導師、ジャ爺もいるぞい。',
    en: 'Grand Archmage, Old Man Jajii is here too.',
    de: 'Der Großerzmagier, der alte Jajii, ist auch hier.',
    fr: 'Le Grand Archimage, le vieux Jajii, est là aussi.',
    ko: '대마도사, 자지이 할아버지도 여기 있다네.',
    'zh-Hant': '大魔導師，賈爺也在這裡喔。',
    it: "C'è anche il Grande Arcimago, il vecchio Jajii.",
    es: 'El Gran Archimago, el viejo Jajii, también está aquí.',
  },
};

const BLOCK_BOSS: SurvivalStageIntroLine = {
  atSeconds: 10,
  text: {
    ja: 'ブロックごとの最終ステージにボスがいるよ。',
    en: 'Each block ends with a boss stage.',
    de: 'Am Ende jedes Blocks wartet ein Boss-Stage.',
    fr: 'Chaque bloc se termine par un combat de boss.',
    ko: '각 블록의 마지막 스테이지에는 보스가 있어.',
    'zh-Hant': '每個區塊的最後一關都有頭目喔。',
    it: 'Ogni blocco termina con uno stage boss.',
    es: 'Cada bloque termina con una fase de jefe.',
  },
};

const HINT_MODE: SurvivalStageIntroLine = {
  atSeconds: 14,
  text: {
    ja: 'HINTありモードと挑戦モードが切り替えられる。クリア記録は挑戦モードのみだよ。',
    en: 'Switch between HINT practice and performance mode. Clears are saved in performance mode only.',
    de: 'Wechsle zwischen HINT-Übungsmodus und Herausforderungsmodus. Siege werden nur im Herausforderungsmodus gespeichert.',
    fr: "Passe du mode pratique HINT au mode défi. Les réussites ne sont enregistrées qu'en mode défi.",
    ko: 'HINT 연습 모드와 도전 모드를 전환할 수 있어. 클리어 기록은 도전 모드에서만 저장돼.',
    'zh-Hant': '可以切換 HINT 練習模式與挑戰模式。通關紀錄只會儲存在挑戰模式中喔。',
    it: 'Passa dalla modalità pratica HINT alla modalità sfida. I completamenti vengono salvati solo in modalità sfida.',
    es: 'Cambia entre el modo de práctica HINT y el modo desafío. Las victorias solo se guardan en el modo desafío.',
  },
};

const STICK: SurvivalStageIntroLine = {
  atSeconds: 18,
  text: {
    ja: 'バーチャルスティックで移動しよう。',
    en: 'Move with the virtual stick.',
    de: 'Bewege dich mit dem virtuellen Stick.',
    fr: 'Déplace-toi avec le stick virtuel.',
    ko: '가상 스틱으로 이동해 보자.',
    'zh-Hant': '用虛擬搖桿移動吧。',
    it: 'Muoviti con lo stick virtuale.',
    es: 'Muévete con el stick virtual.',
  },
};

const KEYBOARD_HINT: SurvivalStageIntroLine = {
  atSeconds: 22,
  text: {
    ja: '光っている鍵盤の色を演奏しよう。',
    en: 'Play the highlighted key colors on the keyboard.',
    de: 'Spiele die hervorgehobenen Tastenfarben auf der Klaviatur.',
    fr: 'Joue les touches colorées mises en surbrillance sur le clavier.',
    ko: '빛나는 건반 색깔을 연주해 보자.',
    'zh-Hant': '彈奏發光顏色的琴鍵吧。',
    it: 'Suona i tasti evidenziati a colori sulla tastiera.',
    es: 'Toca las teclas de color resaltadas en el teclado.',
  },
};

const CORRECT_GREEN: SurvivalStageIntroLine = {
  atSeconds: 26,
  text: {
    ja: '正解したら緑色になるよ。（正解したら次の音へ）',
    en: 'Correct notes turn green. (Then you move to the next note.)',
    de: 'Richtige Töne werden grün. (Dann geht es zum nächsten Ton.)',
    fr: 'Les bonnes notes deviennent vertes. (Puis tu passes à la note suivante.)',
    ko: '정답이면 초록색이 돼. (맞히면 다음 음으로 넘어가.)',
    'zh-Hant': '彈對會變成綠色喔。（答對就進入下一個音）',
    it: 'Le note corrette diventano verdi. (Poi passi alla nota successiva.)',
    es: 'Las notas correctas se vuelven verdes. (Luego pasas a la siguiente nota.)',
  },
};

const COMBO_BUILD: SurvivalStageIntroLine = {
  atSeconds: 30,
  text: {
    ja: '5秒以内に正解し続けるとコンボゲージが溜まるよ。',
    en: 'Keep answering within 5 seconds to build the combo gauge.',
    de: 'Antworte weiter innerhalb von 5 Sekunden, um die Kombo-Anzeige zu füllen.',
    fr: 'Continue de répondre en moins de 5 secondes pour remplir la jauge de combo.',
    ko: '5초 안에 계속 맞히면 콤보 게이지가 차올라.',
    'zh-Hant': '在 5 秒內連續答對就能累積連擊量表喔。',
    it: 'Continua a rispondere entro 5 secondi per caricare la barra combo.',
    es: 'Sigue respondiendo en menos de 5 segundos para llenar el medidor de combo.',
  },
};

const COMBO_MAX: SurvivalStageIntroLine = {
  atSeconds: 34,
  text: {
    ja: 'コンボゲージがMAXになるとゲージ技が発動するよ。',
    en: 'When the combo gauge maxes out, your gauge skill triggers.',
    de: 'Wenn die Kombo-Anzeige voll ist, wird deine Spezialtechnik ausgelöst.',
    fr: 'Quand la jauge de combo est pleine, ta technique spéciale se déclenche.',
    ko: '콤보 게이지가 MAX가 되면 게이지 스킬이 발동돼.',
    'zh-Hant': '連擊量表滿了就會發動必殺技喔。',
    it: 'Quando la barra combo è al massimo, si attiva la tua tecnica speciale.',
    es: 'Cuando el medidor de combo se llena, se activa tu habilidad especial.',
  },
};

const PHRASE_ATTACK: SurvivalStageIntroLine = {
  atSeconds: 26,
  text: {
    ja: '小節が弾けると強い攻撃が発動するよ。',
    en: 'Clear a measure to unleash a strong attack.',
    de: 'Schaffe einen Takt, um einen starken Angriff auszulösen.',
    fr: 'Réussis une mesure pour déclencher une attaque puissante.',
    ko: '마디를 연주하면 강한 공격이 발동돼.',
    'zh-Hant': '彈完一小節就能發動強力攻擊喔。',
    it: 'Completa una misura per sferrare un attacco potente.',
    es: 'Completa un compás para desatar un ataque poderoso.',
  },
};

const CLEAR_90_TEXT = {
  ja: '90秒間生き残ったらクリアだ。',
  en: 'Survive for 90 seconds to clear.',
  de: 'Überlebe 90 Sekunden, um das Stage zu schaffen.',
  fr: 'Survis pendant 90 secondes pour réussir.',
  ko: '90초 동안 살아남으면 클리어야.',
  'zh-Hant': '存活 90 秒就通關了。',
  it: 'Sopravvivi per 90 secondi per completare lo stage.',
  es: 'Sobrevive 90 segundos para superar la fase.',
} as const;

const CLEAR_90: SurvivalStageIntroLine = {
  atSeconds: 38,
  text: CLEAR_90_TEXT,
};

const CLEAR_90_PHR: SurvivalStageIntroLine = {
  atSeconds: 30,
  text: CLEAR_90_TEXT,
};

const CLOSING_TEXT = {
  ja: '全ステージ制覇目指して頑張ろう。',
  en: "Let's aim to conquer every stage!",
  de: 'Lass uns jedes Stage meistern!',
  fr: 'Visons la conquête de chaque niveau !',
  ko: '모든 스테이지 제패를 목표로 힘내 보자!',
  'zh-Hant': '以制霸所有關卡為目標加油吧！',
  it: 'Puntiamo a conquistare ogni stage!',
  es: '¡Vamos a conquistar todas las fases!',
} as const;

const CLOSING: SurvivalStageIntroLine = {
  atSeconds: 42,
  text: CLOSING_TEXT,
};

const CLOSING_PHR: SurvivalStageIntroLine = {
  atSeconds: 34,
  text: CLOSING_TEXT,
};

const basicCourse: SurvivalStageIntroLine = {
  atSeconds: 6,
  text: {
    ja: 'ここは Basic コース。コードの種類ごとに基礎を鍛える場所だよ。',
    en: 'This is the Basic course — train fundamentals chord by chord.',
    de: 'Das ist der Basic-Kurs — trainiere die Grundlagen Akkord für Akkord.',
    fr: 'Voici le cours Basic — travaille les bases accord par accord.',
    ko: '여기는 Basic 코스야. 코드 종류별로 기초를 다지는 곳이지.',
    'zh-Hant': '這裡是 Basic 課程。依和弦類型打好基礎的地方喔。',
    it: 'Questo è il corso Basic — allena le basi accordo dopo accordo.',
    es: 'Este es el curso Basic: entrena los fundamentos acorde por acorde.',
  },
};

const songsCourse: SurvivalStageIntroLine = {
  atSeconds: 6,
  text: {
    ja: 'ここは Songs コース。ジャズスタンダードのコード進行を演奏する場所だよ。',
    en: 'This is the Songs course — play jazz standard progressions.',
    de: 'Das ist der Songs-Kurs — spiele Akkordfolgen aus Jazz-Standards.',
    fr: 'Voici le cours Songs — joue des progressions de standards de jazz.',
    ko: '여기는 Songs 코스야. 재즈 스탠다드의 코드 진행을 연주하는 곳이지.',
    'zh-Hant': '這裡是 Songs 課程。演奏爵士標準曲和弦進行的地方喔。',
    it: 'Questo è il corso Songs — suona le progressioni degli standard jazz.',
    es: 'Este es el curso Songs: toca progresiones de estándares de jazz.',
  },
};

const phrasesCourse: SurvivalStageIntroLine = {
  atSeconds: 6,
  text: {
    ja: 'ここは Phrases コース。小節ごとにコードを演奏するフレーズモードだよ。',
    en: 'This is the Phrases course — chord-by-measure phrase battles.',
    de: 'Das ist der Phrases-Kurs — Phrasen-Kämpfe mit Akkorden pro Takt.',
    fr: 'Voici le cours Phrases — des combats de phrases accord par mesure.',
    ko: '여기는 Phrases 코스야. 마디마다 코드를 연주하는 프레이즈 모드지.',
    'zh-Hant': '這裡是 Phrases 課程。依小節演奏和弦的樂句模式喔。',
    it: 'Questo è il corso Phrases — battaglie di frasi con accordi misura per misura.',
    es: 'Este es el curso Phrases: batallas de frases con acordes por compás.',
  },
};

export const buildBundledSurvivalStageIntroScript = (
  mapCategory: SurvivalStageIntroMapCategory,
): SurvivalStageIntroScript => {
  if (mapCategory === 'phrases') {
    return {
      lineDurationSeconds: LINE_DURATION,
      lines: [
        OPENING,
        JAJII_GREETING,
        phrasesCourse,
        BLOCK_BOSS,
        HINT_MODE,
        STICK,
        KEYBOARD_HINT,
        PHRASE_ATTACK,
        CLEAR_90_PHR,
        CLOSING_PHR,
      ],
    };
  }
  const course = mapCategory === 'basic' ? basicCourse : songsCourse;
  return {
    lineDurationSeconds: LINE_DURATION,
    lines: [
      OPENING,
      JAJII_GREETING,
      course,
      BLOCK_BOSS,
      HINT_MODE,
      STICK,
      KEYBOARD_HINT,
      CORRECT_GREEN,
      COMBO_BUILD,
      COMBO_MAX,
      CLEAR_90,
      CLOSING,
    ],
  };
};
