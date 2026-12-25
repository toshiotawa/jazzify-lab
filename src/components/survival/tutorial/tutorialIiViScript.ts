import type { AppLocale } from '@/i18n/locales';
import type { ChordDefinition } from '@/components/fantasy/FantasyGameEngine';
import type { SurvivalScenarioHandle } from '@/components/survival/scenario/survivalScenarioHandle';
import {
  TUTORIAL_BOOTSTRAP_OVERRIDES,
  type SurvivalScenarioOverrides,
} from '@/components/survival/scenario/survivalScenarioTypes';
import { progressionBassRootName } from '@/utils/chord-utils';
import {
  resolveTutorialLocalizedText,
  type TutorialLocalizedText,
} from './tutorialScriptTypes';
import { TutorialAudioController } from './TutorialAudioController';
import { hasWebMidiInputDeviceInitially } from './tutorialMidiSetup';
import {
  TUTORIAL_CM7,
  TUTORIAL_DM7,
  TUTORIAL_G7,
  TUTORIAL_SCENE3_CM7,
  TUTORIAL_SCENE3_DM7,
  TUTORIAL_SCENE3_G7,
} from './tutorialOnboardingChords';

export interface TutorialRunnerUi {
  setCharacterText: (line: TutorialLocalizedText | string) => void;
  setNarrationText: (text: string) => void;
  setConnectedDeviceLine: (line: string | null) => void;
  setShowPillarCard: (show: boolean) => void;
  setPillarCaption: (caption: string | null) => void;
  setPillarSystemImage: (image: string | null) => void;
  setShowCta: (show: boolean) => void;
}

export interface RunTutorialIiViScriptParams {
  isEnglishCopy: boolean;
  locale?: AppLocale;
  ui: TutorialRunnerUi;
  handle: SurvivalScenarioHandle;
  audio: TutorialAudioController;
  waitForMidiNoteOrTimeout: (seconds: number) => Promise<boolean>;
  waitForFirstInputNote: () => Promise<void>;
  waitForSlotBCompletion: (startPulse: number, seconds: number) => Promise<boolean>;
  onFinish: () => void;
  signal: AbortSignal;
}

const IIVI_TEXT = {
  intro1: {
    ja: 'ジャズって難しそう？\nコードを覚えるのが難しい？',
    en: 'Jazz looks hard?\nChords feel hard to memorize?',
    de: 'Jazz sieht schwer aus?\nAkkorde sind schwer zu merken?',
    fr: 'Le jazz te semble difficile ?\nLes accords sont durs à retenir ?',
    ko: '재즈가 어려워 보이나요?\n코드를 외우기 힘든가요?',
    'zh-Hant': '爵士樂看起來很難？\n覺得和弦很難背嗎？',
    it: 'Il jazz ti sembra difficile?\nGli accordi sono duri da ricordare?',
    es: '¿El jazz parece difícil?\n¿Te cuesta memorizar los acordes?',
  },
  intro2: {
    ja: 'コードを弾くと、ワザが出る。遊んでいるうちに、ジャズの形が身につく。',
    en: 'Play a chord to unleash a move. As you play, jazz starts to stick.',
    de: 'Spiele einen Akkord, um eine Technik auszulösen. Beim Spielen prägen sich die Jazz-Formen ganz von selbst ein.',
    fr: 'Joue un accord pour déclencher une technique. En jouant, les formes du jazz deviennent naturelles.',
    ko: '코드를 연주하면 기술이 나가요. 놀다 보면 재즈의 형태가 자연스럽게 익혀집니다.',
    'zh-Hant': '彈奏和弦就會使出招式。在遊玩的過程中，自然而然記住爵士的形狀。',
    it: 'Suona un accordo per scatenare una mossa. Giocando, le forme del jazz diventano naturali.',
    es: 'Toca un acorde para lanzar un movimiento. Mientras juegas, el jazz se te queda grabado.',
  },
  intro3: {
    ja: 'これがこのアプリの基本です。',
    en: "That's the foundation of this app.",
    de: 'Das ist die Grundlage dieser App.',
    fr: "C'est la base de cette application.",
    ko: '이것이 이 앱의 기본입니다.',
    'zh-Hant': '這就是這個應用程式的基礎。',
    it: 'Questa è la base di questa app.',
    es: 'Esta es la base de esta aplicación.',
  },
  prepareKeyboard: {
    ja: 'キーボードを用意しよう。',
    en: "Let's get your keyboard ready.",
    de: 'Machen wir dein Keyboard bereit.',
    fr: 'Préparons ton clavier.',
    ko: '키보드를 준비해 보자.',
    'zh-Hant': '來準備好鍵盤吧。',
    it: 'Prepariamo la tua tastiera.',
    es: 'Preparemos tu teclado.',
  },
  midiPrompt: {
    ja: 'MIDIキーボードを持っている人は接続してください。\nまだ持っていない人も大丈夫。画面鍵盤でそのまま試せます。',
    en: 'If you have a MIDI keyboard, connect it.\nNo keyboard yet? You can try with the on-screen one.',
    de: 'Wenn du ein MIDI-Keyboard hast, schließe es an.\nNoch keins? Kein Problem — du kannst direkt die Bildschirmtastatur nutzen.',
    fr: "Si tu as un clavier MIDI, connecte-le.\nPas encore ? Pas de souci, tu peux essayer avec le clavier à l'écran.",
    ko: 'MIDI 키보드가 있다면 연결해 주세요.\n아직 없어도 괜찮아요. 화면 건반으로 바로 시도할 수 있습니다.',
    'zh-Hant': '如果有 MIDI 鍵盤，請先連接。\n還沒有也沒關係，可以直接用螢幕鍵盤試試看。',
    it: 'Se hai una tastiera MIDI, collegala.\nNon ne hai ancora una? Nessun problema, puoi provare con la tastiera su schermo.',
    es: 'Si tienes un teclado MIDI, conéctalo.\n¿Aún no tienes? No pasa nada, puedes probar con el teclado en pantalla.',
  },
  connected: {
    ja: '接続できました',
    en: 'Connected',
    de: 'Verbunden',
    fr: 'Connecté',
    ko: '연결되었습니다',
    'zh-Hant': '已連線',
    it: 'Connesso',
    es: 'Conectado',
  },
  playOneKey: {
    ja: '鍵盤を1つ弾いてください',
    en: 'Play one key on your keyboard.',
    de: 'Spiele eine Taste auf deinem Keyboard.',
    fr: 'Joue une touche sur ton clavier.',
    ko: '키보드 건반을 하나 눌러 보세요.',
    'zh-Hant': '請在鍵盤上彈奏一個琴鍵。',
    it: 'Suona un tasto sulla tua tastiera.',
    es: 'Toca una tecla en tu teclado.',
  },
  useOnScreen: {
    ja: '画面鍵盤で試しましょう',
    en: "Let's use the on-screen keyboard.",
    de: 'Lass uns die Bildschirmtastatur verwenden.',
    fr: "Utilisons le clavier à l'écran.",
    ko: '화면 건반으로 시도해 보세요.',
    'zh-Hant': '先用螢幕鍵盤試試吧。',
    it: 'Usiamo la tastiera su schermo.',
    es: 'Usemos el teclado en pantalla.',
  },
  startWithSound: {
    ja: 'まずは音を鳴らすところから。外部キーボードはあとで接続できます。',
    en: 'Start by making sound. You can plug in a keyboard later.',
    de: 'Fang einfach damit an, einen Ton zu spielen. Ein externes Keyboard kannst du später anschließen.',
    fr: 'Commence par produire un son. Tu pourras brancher un clavier plus tard.',
    ko: '먼저 소리를 내는 것부터 시작해요. 외부 키보드는 나중에 연결할 수 있습니다.',
    'zh-Hant': '先從發出聲音開始。外部鍵盤之後再連接也可以。',
    it: 'Inizia facendo suonare una nota. Potrai collegare una tastiera più tardi.',
    es: 'Empieza haciendo sonar una nota. Podrás conectar un teclado más tarde.',
  },
  tryOneNote: {
    ja: '1音弾いてみよう。',
    en: 'Try playing one note.',
    de: 'Versuche, einen Ton zu spielen.',
    fr: 'Essaie de jouer une note.',
    ko: '한 음만 연주해 보자.',
    'zh-Hant': '試著彈一個音吧。',
    it: 'Prova a suonare una nota.',
    es: 'Intenta tocar una nota.',
  },
  dm7Intro: {
    ja: 'まずはDm7。下からCとF、2音だけ。',
    en: 'First, Dm7. Just C and F from the bottom.',
    de: 'Zuerst Dm7. Nur C und F von unten.',
    fr: "D'abord Dm7. Juste Do et Fa en partant du bas.",
    ko: '먼저 Dm7. 아래에서부터 C와 F, 두 음만.',
    'zh-Hant': '首先是 Dm7。從下面數來 C 和 F，只要 2 個音。',
    it: 'Prima Dm7. Solo Do e Fa dal basso.',
    es: 'Primero Dm7. Solo Do y Fa desde abajo.',
  },
  dm7Ok: {
    ja: 'OK。',
    en: 'Nice.',
    de: 'Super.',
    fr: 'Parfait.',
    ko: '좋아.',
    'zh-Hant': '很好。',
    it: 'Bene.',
    es: 'Bien.',
  },
  tryAgain: {
    ja: '大丈夫、次でもう一回。',
    en: 'No worries. Once more.',
    de: 'Kein Problem, beim nächsten Mal noch einmal.',
    fr: 'Pas de souci, on réessaie la prochaine fois.',
    ko: '괜찮아, 다음에 한 번 더 해 보자.',
    'zh-Hant': '沒關係，下次再試一次。',
    it: 'Nessun problema, riproviamo alla prossima.',
    es: 'No pasa nada, lo intentamos otra vez en la siguiente.',
  },
  g7Intro: {
    ja: '次はG7。下からBとF。',
    en: 'Next, G7. B and F from the bottom.',
    de: 'Als Nächstes G7. B und F von unten.',
    fr: 'Ensuite G7. Si et Fa en partant du bas.',
    ko: '다음은 G7. 아래에서부터 B와 F.',
    'zh-Hant': '接下來是 G7。從下面數來 B 和 F。',
    it: 'Poi G7. Si e Fa dal basso.',
    es: 'Después G7. Si y Fa desde abajo.',
  },
  g7Ok: {
    ja: 'いいね、ジャズになってきた',
    en: "Nice. That's starting to sound like jazz.",
    de: 'Klasse, das klingt schon richtig nach Jazz!',
    fr: 'Super, ça commence vraiment à sonner jazz !',
    ko: '좋네, 점점 재즈 같아지고 있어!',
    'zh-Hant': '太棒了，開始有爵士的味道囉！',
    it: 'Bello, inizia davvero a suonare jazz!',
    es: '¡Genial, ya empieza a sonar a jazz!',
  },
  cm7Intro: {
    ja: '最後はCM7。下からBとEで着地しよう。',
    en: 'Last, CM7. Land on B and E from the bottom.',
    de: 'Zuletzt CM7. Lande auf B und E von unten.',
    fr: 'Pour finir CM7. Atterris sur Si et Mi en partant du bas.',
    ko: '마지막은 CM7. 아래에서부터 B와 E로 착지해 보자.',
    'zh-Hant': '最後是 CM7。用由下往上的 B 和 E 著地吧。',
    it: 'Infine CM7. Atterra su Si e Mi dal basso.',
    es: 'Por último CM7. Aterriza en Si y Mi desde abajo.',
  },
  summary1: {
    ja: '今の3つは、ジャズでよく出る進行。',
    en: 'Those three show up all the time in jazz.',
    de: 'Diese drei Akkorde sind eine der häufigsten Folgen im Jazz.',
    fr: 'Ces trois accords forment une progression très courante en jazz.',
    ko: '방금 친 3개는 재즈에서 아주 자주 나오는 진행이야.',
    'zh-Hant': '剛才那 3 個和弦是爵士裡非常常見的進行。',
    it: 'Questi tre accordi formano una progressione molto comune nel jazz.',
    es: 'Estos tres acordes son una progresión muy común en el jazz.',
  },
  summary2: {
    ja: '“II-V-I（ツーファイブワン）”。',
    en: '"Two-Five-One" (II-V-I).',
    de: '„Zwei-Fünf-Eins“ (II-V-I).',
    fr: '« Deux-Cinq-Un » (II-V-I).',
    ko: '“투-파이브-원 (II-V-I)”.',
    'zh-Hant': '「二五一 (II-V-I)」。',
    it: '“Due-Cinque-Uno” (II-V-I).',
    es: '«Dos-Cinco-Uno» (II-V-I).',
  },
  summary3: {
    ja: '理屈はあとで追いつく。\nまずは、指で覚えよう。',
    en: 'Theory will catch up later.\nFirst, let your fingers learn it.',
    de: 'Die Theorie kommt später von allein.\nLass es zuerst deine Finger lernen.',
    fr: "La théorie suivra plus tard.\nLaisse d'abord tes doigts l'apprendre.",
    ko: '이론은 나중에 따라올 거야.\n먼저 손가락으로 기억하자.',
    'zh-Hant': '理論之後自然會跟上。\n先讓手指記住吧。',
    it: 'La teoria arriverà dopo.\nPrima fallo imparare alle tue dita.',
    es: 'La teoría llegará después.\nPrimero deja que lo aprendan tus dedos.',
  },
  unlockMore: {
    ja: 'ここから少しずつ、できることが増えていくよ。',
    en: "From here, you'll slowly unlock more and more.",
    de: 'Von hier an wirst du Schritt für Schritt immer mehr können.',
    fr: "À partir d'ici, tu vas progressivement savoir faire de plus en plus de choses.",
    ko: '이제부터 조금씩 할 수 있는 게 늘어날 거야.',
    'zh-Hant': '從這裡開始，你能做到的事情會一點一點增加喔。',
    it: 'Da qui in poi imparerai passo dopo passo sempre di più.',
    es: 'A partir de aquí, poco a poco podrás hacer cada vez más cosas.',
  },
  pillarChords: {
    ja: '使えるコードが増える。',
    en: "You'll grow your usable chords.",
    de: 'Du lernst immer mehr Akkorde.',
    fr: "Tu enrichis ton vocabulaire d'accords.",
    ko: '사용할 수 있는 코드가 늘어납니다.',
    'zh-Hant': '能運用的和弦會越來越豐富。',
    it: 'Ampli gli accordi che sai usare.',
    es: 'Tendrás cada vez más acordes a tu alcance.',
  },
  pillarRhythm: {
    ja: 'リズムに乗れる。',
    en: "You'll ride the rhythm.",
    de: 'Du findest in den Rhythmus.',
    fr: 'Tu entres dans le rythme.',
    ko: '리듬을 탈 수 있게 됩니다.',
    'zh-Hant': '能輕鬆跟上節奏。',
    it: 'Entri nel ritmo.',
    es: 'Te subirás al ritmo.',
  },
  pillarPhrase: {
    ja: '自分のフレーズで返せる。',
    en: "You'll answer with your own phrases.",
    de: 'Du antwortest mit deinen eigenen Phrasen.',
    fr: 'Tu réponds avec tes propres phrases.',
    ko: '자신만의 프레이즈로 답할 수 있게 됩니다.',
    'zh-Hant': '能用自己的樂句回應。',
    it: 'Rispondi con le tue frasi.',
    es: 'Responderás con tus propias frases.',
  },
  faiClosing: {
    ja: '僕はファイ、君と一緒に冒険できることを楽しみにしているよ',
    en: "I'm Fai, and I can't wait to go on this adventure with you.",
    de: 'Ich bin Fai und freue mich schon riesig auf das Abenteuer mit dir!',
    fr: "Je suis Fai, et j'ai hâte de partir à l'aventure avec toi !",
    ko: '나는 파이야. 너와 함께 모험할 수 있어서 정말 기대돼!',
    'zh-Hant': '我是 Fai，好期待能跟你一起踏上冒險！',
    it: "Sono Fai, e non vedo l'ora di vivere questa avventura insieme a te!",
    es: 'Soy Fai, ¡y estoy deseando vivir esta aventura contigo!',
  },
} satisfies Record<string, TutorialLocalizedText>;

/** iOS G7 と同様: forward 95、横方向 (i−2)×52 の 5体 */
export const ONBOARDING_G7_PERP_OFFSETS_PX = [-104, -52, 0, 52, 104] as const;

function sleep(seconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const ms = Math.max(0, seconds * 1000);
    const t = window.setTimeout(() => resolve(), ms);
    signal.addEventListener(
      'abort',
      () => {
        window.clearTimeout(t);
        resolve();
      },
      { once: true },
    );
  });
}

function scene1Base(): SurvivalScenarioOverrides {
  const o = { ...TUTORIAL_BOOTSTRAP_OVERRIDES };
  o.hideHud = false;
  o.hideStageTitle = true;
  o.hideTimerDisplay = true;
  o.hideKillCounter = true;
  o.hidePauseButton = true;
  o.hideHintBadge = true;
  o.hideStatusStrip = true;
  o.hidePlayerHpBar = true;
  o.hideStaff = true;
  o.hideChordSlots = true;
  o.hideChordPad = true;
  o.blockSlotEvaluation = true;
  return o;
}

function scene2Base(): SurvivalScenarioOverrides {
  const o = { ...TUTORIAL_BOOTSTRAP_OVERRIDES };
  o.hideHud = true;
  o.hideStaff = true;
  o.hideChordSlots = true;
  o.hideComboBadge = true;
  o.hideChordPad = false;
  o.blockChordPadInput = true;
  o.blockMidiGameInput = true;
  o.blockSlotEvaluation = true;
  return o;
}

function scene3Base(): SurvivalScenarioOverrides {
  const o = { ...TUTORIAL_BOOTSTRAP_OVERRIDES };
  o.hideHud = false;
  o.hideStageTitle = true;
  o.hideTimerDisplay = true;
  o.hideKillCounter = true;
  o.hidePauseButton = true;
  o.hideHintBadge = true;
  o.hideStatusStrip = true;
  o.hideStaff = true;
  o.hideChordSlots = true;
  o.hideChordPad = false;
  o.hideComboBadge = true;
  o.scenarioStaffClef = 1;
  o.hideStaffOnBSlotCompletion = true;
  o.useChordMidiNotesForHintHighlights = true;
  o.staffMode = 'progression';
  o.blockSlotEvaluation = false;
  o.blockChordPadInput = false;
  o.blockMidiGameInput = false;
  return o;
}

function scene5Base(): SurvivalScenarioOverrides {
  const o = { ...TUTORIAL_BOOTSTRAP_OVERRIDES };
  o.hideHud = true;
  o.hideStaff = true;
  o.hideChordSlots = true;
  o.hideComboBadge = true;
  o.hideChordPad = false;
  o.blockSlotEvaluation = true;
  o.blockChordPadInput = false;
  o.blockMidiGameInput = true;
  return o;
}

async function playSceneOneChord(
  handle: SurvivalScenarioHandle,
  chord: ChordDefinition,
  spawn: () => void,
  attack: () => void,
  signal: AbortSignal,
): Promise<void> {
  handle.clearEnemies();
  handle.setSlotBChord(chord);
  await sleep(0.35, signal);
  spawn();
  await sleep(0.55, signal);
  const midis = chord.notes;
  if (midis.length > 0) {
    handle.playChordAudio(midis);
    const rootNote =
      (typeof chord.displayName === 'string' && progressionBassRootName(chord.displayName))
      || progressionBassRootName(chord.root)
      || chord.root
      || chord.noteNames?.[0];
    if (rootNote) {
      const { FantasySoundManager } = await import('@/utils/FantasySoundManager');
      FantasySoundManager.playCorrectRootBassNote(rootNote).catch(() => {});
    }
  }
  await sleep(0.25, signal);
  handle.emitChordNameText(chord.displayName);
  await sleep(0.6, signal);
  attack();
  await sleep(0.6, signal);
  handle.clearEnemies();
}

/**
 * onboarding-v1 相当の ii‑V‑I 台本（iOS OnboardingScript 準拠）。
 */
export async function runTutorialIiViScript(params: RunTutorialIiViScriptParams): Promise<void> {
  const {
    isEnglishCopy,
    locale,
    ui,
    handle,
    audio,
    waitForMidiNoteOrTimeout,
    waitForFirstInputNote,
    waitForSlotBCompletion,
    onFinish,
    signal,
  } = params;

  const resolvedLocale: AppLocale = locale ?? (isEnglishCopy ? 'en' : 'ja');
  const lt = (entry: TutorialLocalizedText): string => resolveTutorialLocalizedText(entry, resolvedLocale);

  audio.playAudio('main_bgm', { loop: true });

  ui.setNarrationText('');
  handle.setOverrides(scene1Base());
  handle.setSlotAEnabled(false);
  handle.setSlotBEnabled(true);

  ui.setCharacterText(IIVI_TEXT.intro1);
  await sleep(3, signal);
  ui.setCharacterText(IIVI_TEXT.intro2);
  await sleep(3, signal);
  ui.setCharacterText(IIVI_TEXT.intro3);
  await sleep(3.5, signal);
  ui.setCharacterText('');

  await playSceneOneChord(
    handle,
    TUTORIAL_DM7,
    () => {
      handle.spawnEnemyInFront(88);
    },
    () => {
      handle.emitAttackOnly('A');
    },
    signal,
  );
  await playSceneOneChord(
    handle,
    TUTORIAL_G7,
    () => {
      handle.spawnEnemyInFront(88);
    },
    () => {
      handle.emitAttackOnly('A');
    },
    signal,
  );
  await playSceneOneChord(
    handle,
    TUTORIAL_CM7,
    () => {
      handle.spawnStationaryRing(12, 180);
    },
    () => {
      handle.emitSpecialShockwave();
    },
    signal,
  );

  await sleep(1.2, signal);

  ui.setNarrationText('');
  ui.setCharacterText(IIVI_TEXT.prepareKeyboard);
  handle.setOverrides(scene2Base());
  handle.setSlotBChord(null);
  handle.setSlotBEnabled(false);
  const { releaseTutorialPianoAudio } = await import('./tutorialAudioUnlock');
  releaseTutorialPianoAudio();
  await sleep(2, signal);
  ui.setNarrationText(lt(IIVI_TEXT.midiPrompt));

  const hadDeviceInitially = await hasWebMidiInputDeviceInitially();
  const midiIn5s = await waitForMidiNoteOrTimeout(5);
  if (midiIn5s || hadDeviceInitially) {
    ui.setNarrationText(lt(IIVI_TEXT.connected));
    await sleep(0.6, signal);
    ui.setNarrationText(lt(IIVI_TEXT.playOneKey));
    ui.setCharacterText(IIVI_TEXT.tryOneNote);
    handle.applyMutation((o) => {
      o.blockMidiGameInput = false;
      o.blockChordPadInput = true;
    });
  } else {
    ui.setNarrationText(lt(IIVI_TEXT.useOnScreen));
    await sleep(2, signal);
    ui.setNarrationText(lt(IIVI_TEXT.startWithSound));
    ui.setCharacterText(IIVI_TEXT.tryOneNote);
    handle.applyMutation((o) => {
      o.blockChordPadInput = false;
      o.blockMidiGameInput = true;
    });
  }

  await waitForFirstInputNote();
  handle.emitAttackOnly('A');
  await sleep(1.2, signal);
  ui.setConnectedDeviceLine(null);

  ui.setNarrationText('');
  ui.setCharacterText('');
  handle.setOverrides(scene3Base());
  handle.setSlotAEnabled(false);
  handle.setSlotBEnabled(true);
  handle.applyMutation((o) => {
    o.bChordCompletionAttackSlot = null;
    o.bChordCompletionUseSpecial = false;
  });

  const runChordFight = async (
    chord: ChordDefinition,
    attackSlot: 'A' | 'B' | null,
    useSpecial: boolean,
    spawn: () => void,
    assist: () => void,
  ): Promise<boolean> => {
    handle.clearEnemies();
    handle.setSlotBEnabled(true);
    handle.applyMutation((o) => {
      o.hideStaff = true;
      o.blockSlotEvaluation = false;
      o.useChordMidiNotesForHintHighlights = true;
      o.staffMode = 'progression';
    });
    handle.setSlotBChord(chord);
    handle.applyMutation((o) => {
      o.bChordCompletionAttackSlot = attackSlot;
      o.bChordCompletionUseSpecial = useSpecial;
      o.hideStaff = false;
    });
    spawn();
    const startPulse = handle.getSlotBCompletionPulse();
    const completed = await waitForSlotBCompletion(startPulse, 5);
    if (completed) {
      handle.setSlotBEnabled(false);
      handle.setSlotBChord(chord);
      handle.applyMutation((o) => {
        o.blockSlotEvaluation = true;
        o.hideStaff = false;
        o.useChordMidiNotesForHintHighlights = false;
        o.bChordCompletionAttackSlot = null;
        o.bChordCompletionUseSpecial = false;
      });
      await sleep(0.9, signal);
    } else {
      handle.applyMutation((o) => {
        o.hideStaff = true;
      });
      const midis = chord.notes;
      handle.playChordAudio(midis);
      handle.emitChordNameText(chord.displayName);
      assist();
    }
    handle.applyMutation((o) => {
      o.hideStaff = true;
    });
    handle.setSlotBChord(null);
    handle.setSlotBEnabled(true);
    handle.applyMutation((o) => {
      o.blockSlotEvaluation = false;
      o.useChordMidiNotesForHintHighlights = true;
    });
    await sleep(0.35, signal);
    return completed;
  };

  ui.setCharacterText(IIVI_TEXT.dm7Intro);
  await sleep(0.8, signal);
  const dm7Ok = await runChordFight(
    TUTORIAL_SCENE3_DM7,
    'B',
    false,
    () => {
      handle.spawnEnemyInFront(80);
    },
    () => {
      handle.emitAttackOnly('B');
    },
  );
  ui.setCharacterText(dm7Ok ? IIVI_TEXT.dm7Ok : IIVI_TEXT.tryAgain);
  await sleep(dm7Ok ? 0.8 : 1.4, signal);
  ui.setCharacterText('');
  await sleep(0.35, signal);

  ui.setCharacterText(IIVI_TEXT.g7Intro);
  await sleep(0.8, signal);
  const g7Ok = await runChordFight(
    TUTORIAL_SCENE3_G7,
    'A',
    false,
    () => {
      handle.spawnTutorialPerpendicularOffsets(95, ONBOARDING_G7_PERP_OFFSETS_PX);
    },
    () => {
      handle.emitAttackOnly('A');
    },
  );
  ui.setCharacterText(g7Ok ? IIVI_TEXT.g7Ok : IIVI_TEXT.tryAgain);
  await sleep(g7Ok ? 1.8 : 1.4, signal);
  ui.setCharacterText('');
  await sleep(0.35, signal);

  ui.setCharacterText(IIVI_TEXT.cm7Intro);
  await sleep(0.8, signal);
  await runChordFight(
    TUTORIAL_SCENE3_CM7,
    null,
    true,
    () => {
      handle.spawnStationaryRing(12, 190);
    },
    () => {
      handle.emitSpecialShockwave();
    },
  );
  ui.setCharacterText('');
  await sleep(0.4, signal);

  handle.clearEnemies();
  handle.setSlotBChord(null);
  handle.setSlotBEnabled(false);
  handle.setSlotAEnabled(false);
  handle.applyMutation((o) => {
    o.hideChordSlots = true;
    o.hideStaff = true;
    o.scenarioStaffClef = 1;
    o.hideStaffOnBSlotCompletion = false;
    o.useChordMidiNotesForHintHighlights = false;
    o.blockSlotEvaluation = true;
    o.staffMode = 'hidden';
  });

  ui.setCharacterText(IIVI_TEXT.summary1);
  await sleep(2, signal);
  ui.setCharacterText(IIVI_TEXT.summary2);
  await sleep(2, signal);
  ui.setCharacterText(IIVI_TEXT.summary3);
  await sleep(2.2, signal);

  handle.setOverrides(scene5Base());
  ui.setCharacterText(IIVI_TEXT.unlockMore);
  await sleep(2, signal);
  ui.setCharacterText('');

  const showPillar = async (caption: string, systemImage: string) => {
    ui.setPillarCaption(caption);
    ui.setPillarSystemImage(systemImage);
    ui.setShowPillarCard(true);
    await sleep(2, signal);
    ui.setShowPillarCard(false);
    ui.setPillarCaption(null);
    ui.setPillarSystemImage(null);
  };

  await showPillar(lt(IIVI_TEXT.pillarChords), 'music.note.list');
  await showPillar(lt(IIVI_TEXT.pillarRhythm), 'metronome');
  await showPillar(lt(IIVI_TEXT.pillarPhrase), 'waveform');

  ui.setCharacterText(IIVI_TEXT.faiClosing);
  await sleep(2.5, signal);
  ui.setShowCta(true);
  await sleep(5, signal);

  audio.stopAllAudio();
  if (!signal.aborted) {
    onFinish();
  }
}
