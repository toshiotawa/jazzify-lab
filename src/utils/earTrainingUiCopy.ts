import { translate } from '@/i18n';
import type { AppLocale } from '@/i18n/locales';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';
import type { EarTrainingBattleHudLabels } from '@/game/earTraining/types';

/** Supabase 等から投げられるバトルモード「未検出」メッセージ（UI で他言語へマッピングする） */
export const EAR_TRAINING_STAGE_NOT_FOUND_MESSAGE_JA = 'バトルモードステージが見つかりません';

const resolveLoc = (isEnglish: boolean, locale?: AppLocale): AppLocale =>
  resolveFallbackAppLocale(isEnglish, locale);

export interface EarTrainingMainCopy {
  loading: string;
  preparing: string;
  title: string;
  stageNotFound: string;
  back: string;
  noStagesRegistered: string;
  loadFailedDefault: string;
  stageNotFoundFromFetch: string;
}

export const getEarTrainingMainCopy = (
  isEnglish: boolean,
  locale?: AppLocale,
): EarTrainingMainCopy => {
  const loc = resolveLoc(isEnglish, locale);
  return {
    loading: translate(loc, 'game', 'earTrainingUi.loading'),
    preparing: translate(loc, 'game', 'earTrainingUi.preparing'),
    title: translate(loc, 'game', 'earTrainingUi.title'),
    stageNotFound: translate(loc, 'game', 'earTrainingUi.stageNotFound'),
    back: translate(loc, 'game', 'controls.back'),
    noStagesRegistered: translate(loc, 'game', 'earTrainingUi.noStagesRegistered'),
    loadFailedDefault: translate(loc, 'game', 'earTrainingUi.loadFailedDefault'),
    stageNotFoundFromFetch: translate(loc, 'game', 'earTrainingUi.stageNotFoundFromFetch'),
  };
};

export interface EarTrainingSettingsModalCopy {
  dialogAriaLabel: string;
  title: string;
  closeAriaLabel: string;
  close: string;
  midiHeading: string;
  midiConnected: string;
  midiDisconnected: string;
  volumeHeading: string;
  master: string;
  phraseAudio: string;
  inputPiano: string;
  soundEffects: string;
  osmdTimingAdjustmentHeading: string;
  osmdTimingAdjustmentDescription: string;
  osmdTimingAdjustmentEarlier: string;
  osmdTimingAdjustmentLater: string;
  openTimingAdjustmentMode: string;
  precisionAutoPlayHeading: string;
  precisionAutoPlayDescription: string;
  precisionAutoPlayLabel: string;
}

export const getEarTrainingSettingsModalCopy = (
  isEnglish: boolean,
  locale?: AppLocale,
): EarTrainingSettingsModalCopy => {
  const loc = resolveLoc(isEnglish, locale);
  return {
    dialogAriaLabel: translate(loc, 'game', 'earTraining.battleSettings'),
    title: translate(loc, 'game', 'earTraining.battleSettings'),
    closeAriaLabel: translate(loc, 'game', 'earTrainingUi.closeSettingsAria'),
    close: translate(loc, 'game', 'controls.close'),
    midiHeading: translate(loc, 'game', 'earTrainingUi.midiDevice'),
    midiConnected: translate(loc, 'game', 'earTrainingUi.connected'),
    midiDisconnected: translate(loc, 'game', 'earTrainingUi.notConnected'),
    volumeHeading: translate(loc, 'game', 'earTrainingUi.volume'),
    master: translate(loc, 'game', 'survival.master'),
    phraseAudio: translate(loc, 'game', 'earTraining.phraseAudio'),
    inputPiano: translate(loc, 'game', 'earTraining.inputPiano'),
    soundEffects: translate(loc, 'game', 'survival.sfxShort'),
    osmdTimingAdjustmentHeading: translate(loc, 'game', 'earTraining.timingTitle'),
    osmdTimingAdjustmentDescription: translate(loc, 'game', 'earTraining.timingDesc'),
    osmdTimingAdjustmentEarlier: translate(loc, 'game', 'earTrainingUi.earlierParen'),
    osmdTimingAdjustmentLater: translate(loc, 'game', 'earTrainingUi.laterParen'),
    openTimingAdjustmentMode: translate(loc, 'game', 'earTraining.timingCalibBtn'),
    precisionAutoPlayHeading: translate(loc, 'game', 'earTrainingUi.autoPlayHeading'),
    precisionAutoPlayDescription: translate(loc, 'game', 'earTrainingUi.autoPlayDesc'),
    precisionAutoPlayLabel: 'Auto Play',
  };
};

export interface EarTrainingGameCopy {
  idlePrompt: string;
  stageClear: string;
  gameOver: string;
  timeOver: string;
  failAdvance: string;
  noPhrases: string;
  audioFailed: string;
  countIn: string;
  transitionNextBar: (rank: string) => string;
  correct: (revealedNote?: string) => string;
  chordCompleted: (chordName: string) => string;
  chordWindowFail: (chordName: string) => string;
  missEnemyAttack: string;
  tryAgain: string;
  lessonSaved: string;
  lessonSaving: string;
  phraseLabel: (indexOneBased: number) => string;
}

export const getEarTrainingGameCopy = (
  isEnglish: boolean,
  locale?: AppLocale,
): EarTrainingGameCopy => {
  const loc = resolveLoc(isEnglish, locale);
  return {
    idlePrompt: translate(loc, 'game', 'earTrainingUi.idlePrompt'),
    stageClear: translate(loc, 'game', 'defense.stageClearTitle'),
    gameOver: translate(loc, 'game', 'fantasy.gameOverTitle'),
    timeOver: translate(loc, 'game', 'earTrainingUi.timeOver'),
    failAdvance: translate(loc, 'game', 'earTrainingUi.failAdvance'),
    noPhrases: translate(loc, 'game', 'earTraining.noPhrases'),
    audioFailed: translate(loc, 'game', 'earTrainingUi.audioFailed'),
    countIn: translate(loc, 'game', 'earTrainingUi.countIn'),
    transitionNextBar: (rank) =>
      translate(loc, 'game', 'earTrainingUi.transitionNextBar', { rank }),
    correct: (revealedNote) =>
      revealedNote
        ? translate(loc, 'game', 'earTrainingUi.correctNote', { note: revealedNote })
        : translate(loc, 'game', 'earTrainingUi.correct'),
    chordCompleted: (chordName) =>
      translate(loc, 'game', 'earTrainingUi.chordCompleted', { chord: chordName }),
    chordWindowFail: (chordName) =>
      translate(loc, 'game', 'earTrainingUi.chordWindowFail', { chord: chordName }),
    missEnemyAttack: translate(loc, 'game', 'earTraining.miss'),
    tryAgain: translate(loc, 'game', 'controls.retry'),
    lessonSaved: translate(loc, 'game', 'earTrainingUi.lessonSaved'),
    lessonSaving: translate(loc, 'game', 'earTrainingUi.lessonSaving'),
    phraseLabel: (indexOneBased) =>
      translate(loc, 'game', 'defense.phraseNum', { num: indexOneBased }),
  };
};

export const getEarTrainingBattleHudLabels = (
  isEnglish: boolean,
  locale?: AppLocale,
): EarTrainingBattleHudLabels => {
  const loc = resolveLoc(isEnglish, locale);
  return {
    settings: translate(loc, 'game', 'controls.settings'),
    backShort: translate(loc, 'game', 'controls.back'),
    practiceBadge: translate(loc, 'game', 'controls.practice'),
    battleMode: translate(loc, 'game', 'earTrainingUi.battleMode'),
    practiceMode: translate(loc, 'game', 'controls.practice'),
    lobbyBack: translate(loc, 'game', 'controls.back'),
    resultWin: translate(loc, 'game', 'earTrainingUi.resultWin'),
    resultLose: translate(loc, 'game', 'earTrainingUi.resultLose'),
    resultTimeOver: translate(loc, 'game', 'earTrainingUi.timeOver'),
  };
};

export const formatEarTrainingPhraseIntroLine = (
  isEnglish: boolean,
  phraseIndex: number,
  totalPhrases: number,
  locale?: AppLocale,
): string => {
  const loc = resolveLoc(isEnglish, locale);
  return translate(loc, 'game', 'earTrainingUi.phraseIntro', {
    current: phraseIndex + 1,
    total: totalPhrases,
  });
};

/** コードクイズ開始時の大バナー文言（必要正解数はステージ値をそのまま表示） */
export const formatEarTrainingChordQuizIntroLine = (
  isEnglish: boolean,
  requiredCorrectCount: number,
  locale?: AppLocale,
): string => {
  const loc = resolveLoc(isEnglish, locale);
  return translate(loc, 'game', 'earTrainingUi.chordQuizIntro', {
    count: requiredCorrectCount,
  });
};

export const formatEarTrainingCountInDisplay = (
  isEnglish: boolean,
  countValue: number,
  locale?: AppLocale,
): string => {
  const loc = resolveLoc(isEnglish, locale);
  return translate(loc, 'game', 'earTrainingUi.countDisplay', {
    count: countValue,
  });
};

/** chord_osmd ロビー開始案内（OSMD 等の内部用語は出さない） */
export const getEarTrainingRhythmBattleStartCopy = (
  isEnglish: boolean,
  selfPaced: boolean,
  locale?: AppLocale,
): string => {
  const loc = resolveLoc(isEnglish, locale);
  return translate(
    loc,
    'game',
    selfPaced ? 'earTrainingUi.startSelfPaced' : 'earTrainingUi.startRhythmBattle',
  );
};

/** chord_osmd 画面の読み込み中表示 */
export const getEarTrainingRhythmBattleLoadingCopy = (
  isEnglish: boolean,
  locale?: AppLocale,
): string => {
  const loc = resolveLoc(isEnglish, locale);
  return translate(loc, 'game', 'earTraining.preparingBattle');
};

export interface EarTrainingTimingAdjustmentCopy {
  title: string;
  bluetoothNoticeTitle: string;
  bluetoothNoticeBody: string;
  bluetoothNoticeOk: string;
  loopConfirmTitle: string;
  loopConfirmOk: string;
  loopConfirmRetry: string;
  sliderHeading: string;
  sliderHammerEarlyHint: string;
  sliderAudioEarlyHint: string;
  sliderOffsetLabel: string;
  questAdvance: string;
  questComplete: string;
  settingsBack: string;
}

export const getEarTrainingTimingAdjustmentCopy = (
  isEnglish: boolean,
  locale?: AppLocale,
): EarTrainingTimingAdjustmentCopy => {
  const loc = resolveLoc(isEnglish, locale);
  return {
    title: translate(loc, 'game', 'earTrainingUi.timingTitle'),
    bluetoothNoticeTitle: translate(loc, 'game', 'earTrainingUi.btTitle'),
    bluetoothNoticeBody: translate(loc, 'game', 'earTrainingUi.btBody'),
    bluetoothNoticeOk: 'OK',
    loopConfirmTitle: translate(loc, 'game', 'earTraining.loopCompleteAsk'),
    loopConfirmOk: 'OK',
    loopConfirmRetry: translate(loc, 'game', 'controls.retry'),
    sliderHeading: translate(loc, 'game', 'earTraining.timingTitle'),
    sliderHammerEarlyHint: translate(loc, 'game', 'earTrainingUi.hammerEarly'),
    sliderAudioEarlyHint: translate(loc, 'game', 'earTrainingUi.audioEarly'),
    sliderOffsetLabel: translate(loc, 'game', 'earTraining.offset'),
    questAdvance: translate(loc, 'game', 'earTrainingUi.continue'),
    questComplete: translate(loc, 'game', 'earTrainingUi.complete'),
    settingsBack: translate(loc, 'game', 'controls.back'),
  };
};
