import { translate } from '@/i18n';
import type { AppLocale } from '@/i18n/locales';
import type { BalloonRushStageType } from '@/utils/balloonRushStageDefinitions';
import type { EarTrainingStage } from '@/types';
import type { StageDefinition } from '@/components/survival/SurvivalStageDefinitions';
import {
  formatSurvivalEncounterLabel,
  formatSurvivalStageModeLabel,
} from '@/components/survival/SurvivalStageDefinitions';
import { getEarTrainingLessonClearConditionText } from '@/utils/earTrainingLessonClearCondition';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';

type EarTrainingModeLabelSource = Pick<EarTrainingStage, 'mode'>;

const EAR_TRAINING_MODE_KEY_MAP: Readonly<Record<string, string>> = {
  phrase: 'lessonReq.mode.phrase',
  chord_voicing: 'lessonReq.mode.chord_voicing',
  chord_quiz: 'lessonReq.mode.chord_quiz',
  chord_osmd: 'lessonReq.mode.chord_osmd',
  chord_precision: 'lessonReq.mode.chord_precision',
  adlib: 'lessonReq.mode.adlib',
  phrase_pair_adlib: 'lessonReq.mode.phrase_pair_adlib',
  adlib_call_response: 'lessonReq.mode.adlib_call_response',
};

function formatEarTrainingModeLabel(
  stage: EarTrainingModeLabelSource | null | undefined,
  locale: AppLocale,
): string {
  const mode = stage?.mode;
  const key = (mode && EAR_TRAINING_MODE_KEY_MAP[mode]) || 'lessonReq.mode.default';
  return translate(locale, 'learning', key);
}

function formatBalloonRushStageModeLabel(
  stageType: BalloonRushStageType | null | undefined,
  locale: AppLocale,
): string {
  return translate(
    locale,
    'learning',
    stageType === 'random' ? 'lessonReq.balloon.random' : 'lessonReq.balloon.progression',
  );
}

type SurvivalLessonRequirementLines = {
  modeEncounterLine: string;
  clearLine: string;
};

export const buildSurvivalLessonRequirementDisplay = (
  stage: StageDefinition,
  isBossEncounter: boolean,
  timeLimitSec: number,
  killQuota: number,
  isEnglish: boolean,
  locale?: AppLocale,
): SurvivalLessonRequirementLines => {
  const resolvedLocale = resolveFallbackAppLocale(isEnglish, locale);
  const modeLabel = formatSurvivalStageModeLabel(stage, isEnglish, resolvedLocale);
  const encounterLabel = formatSurvivalEncounterLabel(stage, isEnglish, resolvedLocale);
  const encounter = isBossEncounter
    ? translate(resolvedLocale, 'learning', 'lessonReq.survival.boss')
    : encounterLabel;
  const modeEncounterLine = translate(resolvedLocale, 'learning', 'lessonReq.survival.modeEncounter', {
    mode: modeLabel,
    encounter,
  });
  if (stage.playMode === 'code_run') {
    return {
      modeEncounterLine,
      clearLine: translate(resolvedLocale, 'learning', 'lessonReq.survival.clearGoal'),
    };
  }
  const clearLine = isBossEncounter
    ? translate(resolvedLocale, 'learning', 'lessonReq.survival.clearBoss')
    : translate(resolvedLocale, 'learning', 'lessonReq.survival.clearSurvive', {
        sec: timeLimitSec,
        kills: killQuota,
      });
  return { modeEncounterLine, clearLine };
};

type EarTrainingLessonRequirementLines = {
  taskTypeLine: string;
  clearLine: string;
};

export const buildEarTrainingLessonRequirementDisplay = (
  stage: (Pick<EarTrainingStage, 'mode'> &
    Partial<Pick<EarTrainingStage, 'quiz_duration_seconds' | 'quiz_required_correct_count' | 'osmd_hp_passes'>>)
    | null
    | undefined,
  isEnglish: boolean,
  locale?: AppLocale,
): EarTrainingLessonRequirementLines => {
  const resolvedLocale = resolveFallbackAppLocale(isEnglish, locale);
  const taskTypePrefix = translate(resolvedLocale, 'learning', 'lessonReq.taskTypeLabel');
  const clearPrefix = translate(resolvedLocale, 'learning', 'lessonReq.clearLabel');
  const modeLabel = formatEarTrainingModeLabel(stage, resolvedLocale);
  const body = getEarTrainingLessonClearConditionText(stage, isEnglish, resolvedLocale);
  return {
    taskTypeLine: `${taskTypePrefix}: ${modeLabel}`,
    clearLine: `${clearPrefix}: ${body}`,
  };
};

type BalloonRushLessonRequirementLines = {
  taskTypeLine: string;
  clearLine: string;
};

/** Web `BalloonRushStageRow`（lesson ネスト）と snake_case で整合 */
type BalloonRushLessonStageSnapshot = {
  stage_type?: BalloonRushStageType | null;
  time_limit_sec?: number | null;
  pop_quota?: number | null;
};

export const buildBalloonRushLessonRequirementDisplay = (
  stage: BalloonRushLessonStageSnapshot | null | undefined,
  isEnglish: boolean,
  locale?: AppLocale,
): BalloonRushLessonRequirementLines | null => {
  const tl = typeof stage?.time_limit_sec === 'number' ? stage.time_limit_sec : undefined;
  const pq = typeof stage?.pop_quota === 'number' ? stage.pop_quota : undefined;
  if (tl === undefined || pq === undefined) {
    return null;
  }
  const resolvedLocale = resolveFallbackAppLocale(isEnglish, locale);
  const taskTypePrefix = translate(resolvedLocale, 'learning', 'lessonReq.taskTypeLabel');
  const clearPrefix = translate(resolvedLocale, 'learning', 'lessonReq.clearLabel');
  const st: BalloonRushStageType =
    stage?.stage_type === 'random' ? 'random' : 'progression';
  const modeLabel = formatBalloonRushStageModeLabel(st, resolvedLocale);
  const body = translate(resolvedLocale, 'learning', 'lessonReq.balloon.clear', {
    sec: tl,
    count: pq,
  });
  return {
    taskTypeLine: `${taskTypePrefix}: ${modeLabel}`,
    clearLine: `${clearPrefix}: ${body}`,
  };
};

type VideoLessonRequirementLines = {
  taskTypeLine: string;
  clearLine: string;
};

type VideoLessonStageSnapshot = {
  duration_sec?: number | null;
  duration_en_sec?: number | null;
  required_watch_ratio?: number | null;
};

const formatApproxDurationMinutes = (
  durationSec: number | null | undefined,
  locale: AppLocale,
): string | null => {
  if (typeof durationSec !== 'number' || !(durationSec > 0)) {
    return null;
  }
  const minutes = Math.max(1, Math.round(durationSec / 60));
  return translate(locale, 'learning', 'lessonReq.video.approxMinutes', { minutes });
};

export const buildVideoLessonRequirementDisplay = (
  stage: VideoLessonStageSnapshot | null | undefined,
  isEnglish: boolean,
  locale?: AppLocale,
): VideoLessonRequirementLines => {
  const resolvedLocale = resolveFallbackAppLocale(isEnglish, locale);
  const taskTypePrefix = translate(resolvedLocale, 'learning', 'lessonReq.taskTypeLabel');
  const clearPrefix = translate(resolvedLocale, 'learning', 'lessonReq.clearLabel');
  const durationHint = formatApproxDurationMinutes(
    resolvedLocale !== 'ja'
      ? (stage?.duration_en_sec ?? stage?.duration_sec)
      : stage?.duration_sec,
    resolvedLocale,
  );
  const taskTypeBody = durationHint
    ? translate(resolvedLocale, 'learning', 'lessonReq.video.watchWithDuration', { duration: durationHint })
    : translate(resolvedLocale, 'learning', 'lessonReq.video.watch');
  const ratioRaw = stage?.required_watch_ratio;
  const ratio = typeof ratioRaw === 'number' && Number.isFinite(ratioRaw) ? ratioRaw : 0.9;
  const percent = Math.round(Math.min(1, Math.max(0.5, ratio)) * 100);
  const clearBody = translate(resolvedLocale, 'learning', 'lessonReq.video.clear', { percent });
  return {
    taskTypeLine: `${taskTypePrefix}: ${taskTypeBody}`,
    clearLine: `${clearPrefix}: ${clearBody}`,
  };
};

export type TrainingGoalSetRequirementLines = {
  badgeLabel: string;
  clearLine: string;
};

export const buildTrainingGoalSetRequirementDisplay = (
  isEnglish: boolean,
  locale?: AppLocale,
): TrainingGoalSetRequirementLines => {
  const resolvedLocale = resolveFallbackAppLocale(isEnglish, locale);
  return {
    badgeLabel: translate(resolvedLocale, 'learning', 'lessonReq.goalSet.badge'),
    clearLine: translate(resolvedLocale, 'learning', 'lessonReq.goalSet.clear'),
  };
};

export const formatTrainingGoalSetProgressLabel = (
  percent: number,
  cleared: number,
  total: number,
): string => `${percent}% (${cleared}/${total})`;
