/**
 * サバイバル開始前: 練習（HINT）/ 本番の確認モーダル
 */

import React, { useEffect, useState } from 'react';
import { useTranslation } from '@/i18n/useTranslation';
import type { StageDefinition } from './SurvivalStageDefinitions';
import {
  formatSurvivalEncounterLabel,
  formatSurvivalStageModeLabel,
  isBlockLastStage,
  STAGE_TIME_LIMIT_SECONDS,
  survivalStageUsesCompositePhrasePattern,
} from './SurvivalStageDefinitions';
import { getStageKillQuotaForStage } from './survivalFirstBlockStage';
import type { ResolvedSurvivalLessonRuntime } from '@/utils/survivalLessonConfig';
import { resolveLocalizedRecordField, type AppLocale } from '@/i18n/locales';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import { resolveAudienceLocale, resolveFallbackAppLocale } from '@/utils/globalAudience';

export type SurvivalRunPrepVariant = 'lesson' | 'map' | 'balloon_rush';

interface SurvivalRunPrepModalProps {
  isOpen: boolean;
  variant: SurvivalRunPrepVariant;
  stage: StageDefinition | null;
  lessonRuntime?: ResolvedSurvivalLessonRuntime;
  isEnglishCopy: boolean;
  /** モーダルを開いたときの初期 HINT（練習）状態 */
  initialHintMode: boolean;
  /** コードラン: モーダルを開いたときの初期オートラン状態 */
  initialAutoRun?: boolean;
  onCancel: () => void;
  /** true = HINT（練習）。コードラン時は第2引数 autoRun = オート操作 */
  onConfirm: (hintMode: boolean, autoRun?: boolean) => void;
}

const SurvivalRunPrepModal: React.FC<SurvivalRunPrepModalProps> = ({
  isOpen,
  variant,
  stage,
  lessonRuntime,
  isEnglishCopy,
  initialHintMode,
  initialAutoRun = false,
  onCancel,
  onConfirm,
}) => {
  const profile = useAuthStore((state) => state.profile);
  const geoCountry = useGeoStore((state) => state.country);
  const resolvedLocale = resolveAudienceLocale({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });
  const audienceLocale: AppLocale = isEnglishCopy
    ? (resolvedLocale === 'ja' ? 'en' : resolvedLocale)
    : 'ja';
  const { t } = useTranslation(audienceLocale, 'game');
  const [hintLocal, setHintLocal] = useState(initialHintMode);
  const [autoRunLocal, setAutoRunLocal] = useState(initialAutoRun);
  const showCodeRunControl = stage?.playMode === 'code_run' && variant === 'lesson';

  useEffect(() => {
    if (isOpen) {
      setHintLocal(initialHintMode);
      setAutoRunLocal(initialAutoRun);
    }
  }, [isOpen, initialHintMode, initialAutoRun]);

  if (!isOpen || !stage) {
    return null;
  }

  const title =
    variant === 'balloon_rush'
      ? t('survival.startBalloon')
      : stage.playMode === 'code_run'
        ? t('survival.startCodeRun')
      : variant === 'lesson'
        ? t('survival.startTask')
        : t('survival.startStage');

  const modeLine = formatSurvivalStageModeLabel(stage, isEnglishCopy, audienceLocale);
  const encounterLine = formatSurvivalEncounterLabel(stage, isEnglishCopy, audienceLocale);
  const stageTitle = resolveLocalizedRecordField(
    { name: stage.name, name_en: stage.nameEn, i18n: stage.i18n },
    'name',
    audienceLocale,
  );

  const practiceLabel = t('survival.practiceHintLabel');
  const realLabel = t('controls.performance');
  const cancelLabel = t('controls.back');
  const startLabel = t('play.start');

  const stageKillQuota = lessonRuntime?.killQuota ?? getStageKillQuotaForStage(stage);
  const timeLimitSec = lessonRuntime?.timeLimitSec ?? stage.runTimeLimitSec ?? STAGE_TIME_LIMIT_SECONDS;

  const compositeLocked = stage.playMode !== 'code_run'
    && (survivalStageUsesCompositePhrasePattern(stage) || stage.blockKey === 'lesson_composite');

  const isBossEncounter = compositeLocked
    || (stage.playMode !== 'code_run' && isBlockLastStage(stage.stageNumber, stage.mapCategory));

  const clearSummary = variant === 'balloon_rush'
    ? (t('survival.goalBalloon', { sec: timeLimitSec, count: stageKillQuota }))
    : stage.playMode === 'code_run'
      ? (variant === 'lesson'
        ? (t('survival.goalReachReal'))
        : (t('survival.goalReachHint')))
    : isBossEncounter
      ? (t('survival.goalBoss'))
      : variant === 'lesson'
        ? (t('survival.goalSurviveReal', { sec: timeLimitSec, kills: stageKillQuota }))
        : (t('survival.goalSurviveHint', { sec: timeLimitSec, kills: stageKillQuota }));

  const compositeNote = compositeLocked
    ? (t('survival.bossOnlyHint'))
    : '';

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-amber-500/40 bg-gradient-to-b from-[#1a1025] to-[#0a0610] p-6 text-white shadow-xl">
        <h2 className="mb-3 text-xl font-bold text-amber-100">{title}</h2>
        <div className="mb-4 space-y-1 text-sm text-gray-200">
          <div>
            <span className="text-gray-400">{t('defense.stageLabel')}: </span>
            <span className="font-medium">{stageTitle}</span>
          </div>
          <div>
            <span className="text-gray-400">{t('survival.modeLabel')}: </span>
            <span>{modeLine}</span>
          </div>
          {variant !== 'balloon_rush' ? (
            <div>
              <span className="text-gray-400">{t('survival.encounterLabel')}: </span>
              <span>{encounterLine}</span>
            </div>
          ) : null}
          <p className="mt-2 text-xs leading-relaxed text-gray-400">{clearSummary}</p>
          {compositeNote ? (
            <p className="mt-2 rounded-md border border-amber-600/30 bg-amber-950/30 p-2 text-xs leading-relaxed text-amber-100">
              {compositeNote}
            </p>
          ) : null}
        </div>

        {compositeLocked ? null : (
          <fieldset className="mb-5 space-y-2">
            <legend className="mb-2 text-sm font-semibold text-gray-300">
              {t('fantasy.runMode')}
            </legend>
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-white/10 bg-black/30 px-3 py-2 hover:bg-white/5">
              <input
                type="radio"
                name="survival-run-mode"
                checked={!hintLocal}
                onChange={() => setHintLocal(false)}
                className="radio radio-sm radio-warning"
              />
              <span>{realLabel}</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-white/10 bg-black/30 px-3 py-2 hover:bg-white/5">
              <input
                type="radio"
                name="survival-run-mode"
                checked={hintLocal}
                onChange={() => setHintLocal(true)}
                className="radio radio-sm radio-warning"
              />
              <span>{practiceLabel}</span>
            </label>
          </fieldset>
        )}

        {showCodeRunControl ? (
          <fieldset className="mb-5 space-y-2">
            <legend className="mb-2 text-sm font-semibold text-cyan-200">
              {t('survival.characterControl')}
            </legend>
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-cyan-500/20 bg-black/30 px-3 py-2 hover:bg-white/5">
              <input
                type="radio"
                name="code-run-control"
                checked={!autoRunLocal}
                onChange={() => setAutoRunLocal(false)}
                className="radio radio-sm radio-info"
              />
              <span>{t('survival.manual')}</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-cyan-500/20 bg-black/30 px-3 py-2 hover:bg-white/5">
              <input
                type="radio"
                name="code-run-control"
                checked={autoRunLocal}
                onChange={() => setAutoRunLocal(true)}
                className="radio radio-sm radio-info"
              />
              <span>{t('survival.auto')}</span>
            </label>
          </fieldset>
        ) : null}

        <div className="flex flex-col gap-2 sm:flex-row-reverse sm:justify-end">
          <button
            type="button"
            className="btn btn-warning btn-sm sm:btn-md"
            onClick={() => onConfirm(
              compositeLocked ? false : hintLocal,
              showCodeRunControl ? autoRunLocal : undefined,
            )}
          >
            {startLabel}
          </button>
          <button type="button" className="btn btn-ghost btn-sm text-gray-300 sm:btn-md" onClick={onCancel}>
            {cancelLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export default SurvivalRunPrepModal;
