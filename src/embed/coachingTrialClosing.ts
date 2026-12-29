import type { EarTrainingTimingAdjustmentEntry } from '@/utils/earTrainingTimingAdjustmentLaunch';
import {
  OSMD_TIMING_MQ_TUTORIAL_CONTENT_REF,
} from '@/components/earTraining/tutorial/buildOsmdTimingAdjustmentV1Script';
import type {
  EarTrainingTutorialDialogueLine,
  EarTrainingTutorialScene,
} from '@/components/earTraining/tutorial/earTrainingTutorialScriptTypes';

export const COACHING_TRIAL_CLOSING_LINES: readonly EarTrainingTutorialDialogueLine[] = [
  {
    speaker: 'partner',
    ja: 'これが気に入ったら明日も来るといい',
    en: 'If you like this, come back tomorrow.',
    de: 'Wenn dir das gefällt, komm morgen wieder.',
    fr: 'Si cela te plaît, reviens demain.',
    ko: '이게 마음에 들면 내일도 오너라.',
    'zh-Hant': '若你喜歡這個，明天再來吧。',
    it: 'Se ti piace, torna domani.',
    es: 'Si te gusta esto, vuelve mañana.',
  },
  {
    speaker: 'partner',
    ja: 'お主にふさわしい課題を用意して待っておるぞ',
    en: 'I will have a challenge ready that suits you.',
    de: 'Ich halte eine Aufgabe bereit, die zu dir passt.',
    fr: 'Je préparerai un défi qui te convient.',
    ko: '너에게 맞는 과제를 준비해 기다리마.',
    'zh-Hant': '我會準備適合你的課題等你。',
    it: 'Ti preparo una sfida adatta a te.',
    es: 'Te tendré preparado un reto a tu medida.',
  },
];

export const playsTimingAdjustmentClearJingle = (
  entry: EarTrainingTimingAdjustmentEntry,
): boolean => entry === 'quest';

const shouldReplaceCoachingTrialClosing = (
  entry: EarTrainingTimingAdjustmentEntry,
  previousScene: EarTrainingTutorialScene | undefined,
  scene: EarTrainingTutorialScene,
): boolean => (
  entry === 'trial'
  && scene.type === 'dialogue_only'
  && previousScene?.type === 'chord_osmd'
  && previousScene.contentRef === OSMD_TIMING_MQ_TUTORIAL_CONTENT_REF
);

export const resolveCoachingTrialClosingScene = (
  scenes: readonly EarTrainingTutorialScene[],
  sceneIndex: number,
  scene: EarTrainingTutorialScene,
  entry: EarTrainingTimingAdjustmentEntry,
): EarTrainingTutorialScene => {
  const previous = scenes[sceneIndex - 1];
  if (!shouldReplaceCoachingTrialClosing(entry, previous, scene) || scene.type !== 'dialogue_only') {
    return scene;
  }
  return {
    ...scene,
    lines: [...COACHING_TRIAL_CLOSING_LINES],
  };
};
