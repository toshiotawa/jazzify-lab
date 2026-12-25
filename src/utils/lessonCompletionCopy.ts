import { translate } from '@/i18n';
import type { AppLocale } from '@/i18n/locales';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';

export type LessonCompletionCopyState = 'ready' | 'blocked' | 'completed' | 'submitting';

type LessonCompletionStateInput = {
  isCompleted: boolean;
  isSubmitting: boolean;
  allRequirementsCompleted: boolean;
};

const loc = (isEnglish: boolean, locale?: AppLocale): AppLocale =>
  resolveFallbackAppLocale(isEnglish, locale);

export const isLessonDetailQuestCompleted = (input: {
  isPlayMapQuest: boolean;
  playMapNodeCleared: boolean;
  lessonCompleted: boolean;
}): boolean =>
  input.isPlayMapQuest ? input.playMapNodeCleared : input.lessonCompleted;

export const resolveLessonCompletionState = ({
  isCompleted,
  isSubmitting,
  allRequirementsCompleted,
}: LessonCompletionStateInput): LessonCompletionCopyState => {
  if (isCompleted) {
    return 'completed';
  }
  if (isSubmitting) {
    return 'submitting';
  }
  if (allRequirementsCompleted) {
    return 'ready';
  }
  return 'blocked';
};

export const playMapReturnToMapButtonCopy = (isEnglish: boolean, locale?: AppLocale): string =>
  translate(loc(isEnglish, locale), 'game', 'controls.backToMap');

export const lessonCompletionSectionTitle = (isEnglish: boolean, locale?: AppLocale): string =>
  translate(loc(isEnglish, locale), 'learning', 'quest.finalStep');

export type LessonCompletionButtonCopy = {
  primary: string;
  secondary?: string;
};

export const lessonCompletionButtonCopy = (
  state: LessonCompletionCopyState,
  isEnglish: boolean,
  locale?: AppLocale,
): LessonCompletionButtonCopy => {
  const l = loc(isEnglish, locale);
  switch (state) {
    case 'completed':
      return {
        primary: translate(l, 'learning', 'quest.questCompleted'),
      };
    case 'submitting':
      return {
        primary: translate(l, 'learning', 'quest.completing'),
      };
    case 'ready':
      return {
        primary: translate(l, 'learning', 'quest.completeQuestBtn'),
        secondary: translate(l, 'learning', 'quest.unlockNext'),
      };
    case 'blocked':
      return {
        primary: translate(l, 'learning', 'quest.completeQuestBtn'),
      };
  }
};

export const lessonCompletionCalloutCopy = (
  state: LessonCompletionCopyState,
  isEnglish: boolean,
  locale?: AppLocale,
): string => {
  const l = loc(isEnglish, locale);
  switch (state) {
    case 'ready':
      return translate(l, 'learning', 'quest.forceClearDesc');
    case 'blocked':
      return translate(l, 'learning', 'quest.completeAllTasksFirst');
    case 'completed':
      return translate(l, 'learning', 'quest.alreadyCompleted');
    case 'submitting':
      return translate(l, 'learning', 'quest.savingProgress');
  }
};

export const lessonCompletionBlockedToastCopy = (
  isEnglish: boolean,
  locale?: AppLocale,
): string => translate(loc(isEnglish, locale), 'learning', 'quest.completeAllAlert');

export const lessonCompletionSuccessToastCopy = (
  isEnglish: boolean,
  locale?: AppLocale,
): string => translate(loc(isEnglish, locale), 'learning', 'quest.questCompleted');

export const lessonCompletionSuccessToastTitleCopy = (
  isEnglish: boolean,
  locale?: AppLocale,
): string => `🎉 ${translate(loc(isEnglish, locale), 'learning', 'quest.done')}`;

export const lessonCompletionErrorToastCopy = (
  isEnglish: boolean,
  locale?: AppLocale,
): string => translate(loc(isEnglish, locale), 'learning', 'quest.saveFailed');

export type QuestReadyToCompletePromptCopy = {
  heading: string;
  body: string;
  complete: string;
  later: string;
  tryOptionalTask?: string;
};

export type QuestReadyToCompletePromptOptions = {
  hasOptionalRemaining?: boolean;
};

export const questReadyToCompletePromptCopy = (
  isEnglish: boolean,
  options?: QuestReadyToCompletePromptOptions,
  locale?: AppLocale,
): QuestReadyToCompletePromptCopy => {
  const l = loc(isEnglish, locale);
  if (options?.hasOptionalRemaining) {
    return {
      heading: translate(l, 'learning', 'completion.readyTitle'),
      body: translate(l, 'learning', 'completion.readyOptionalBody'),
      complete: translate(l, 'learning', 'quest.completeQuestBtn'),
      later: translate(l, 'common', 'common.later'),
      tryOptionalTask: translate(l, 'learning', 'completion.tryOptional'),
    };
  }

  return {
    heading: translate(l, 'learning', 'completion.allDoneTitle'),
    body: translate(l, 'learning', 'completion.allDoneBody'),
    complete: translate(l, 'learning', 'quest.completeQuestBtn'),
    later: translate(l, 'common', 'common.later'),
  };
};

export type TaskClearPromptMode = 'afterClear' | 'entry';

export type TaskClearNextStepPromptCopy = {
  heading: string;
  body: string;
  nextTask: string;
  stopForToday: string;
  showCelebrationEmoji: boolean;
};

export const taskClearNextStepPromptCopy = (
  isEnglish: boolean,
  mode: TaskClearPromptMode = 'afterClear',
  locale?: AppLocale,
): TaskClearNextStepPromptCopy => {
  const l = loc(isEnglish, locale);
  if (mode === 'entry') {
    return {
      heading: translate(l, 'learning', 'completion.beginTitle'),
      body: translate(l, 'learning', 'completion.beginBody'),
      nextTask: translate(l, 'learning', 'completion.startBtn'),
      stopForToday: translate(l, 'learning', 'completion.stopToday'),
      showCelebrationEmoji: false,
    };
  }
  return {
    heading: translate(l, 'learning', 'completion.taskClearedTitle'),
    body: translate(l, 'learning', 'completion.taskClearedBody'),
    nextTask: translate(l, 'learning', 'completion.nextTaskBtn'),
    stopForToday: translate(l, 'learning', 'completion.stopToday'),
    showCelebrationEmoji: true,
  };
};
