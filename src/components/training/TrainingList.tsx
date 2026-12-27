import React, { useMemo, useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { useLocation } from 'react-router-dom';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';
import { useTranslation } from '@/i18n/useTranslation';
import { FaChevronDown, FaChevronRight, FaInfoCircle } from 'react-icons/fa';

import { BalloonCategory } from './BalloonCategory';
import { TrainingInfoModal } from '@/components/training/TrainingInfoModal';
import { TrainingBestBadges } from '@/components/training/TrainingBestBadges';
import { TrainingGoalBanner } from '@/components/training/TrainingGoalBanner';
import { TrainingHabitSection } from '@/components/training/TrainingHabitSection';
import { resolveCollapsedTrainingCategoryIds } from '@/game/training/trainingCategoryAccordion';
import { computeTrainingGoalProgress } from '@/game/training/trainingGoalProgress';
import type {
  TrainingCategoryWithTrainings,
  TrainingGoalSet,
  TrainingScoreSummary,
  TrainingUiText,
} from '@/game/training/trainingTypes';
import { cn } from '@/utils/cn';
import type { AppLocale } from '@/i18n/locales';
import { trainingDisplayTitle } from '@/utils/trainingCopy';

interface TrainingListProps {
  readonly categories: readonly TrainingCategoryWithTrainings[];
  readonly summaryByTrainingId: ReadonlyMap<string, TrainingScoreSummary>;
  readonly activeGoalSet: TrainingGoalSet | null;
  readonly goalStageNumber: number;
  readonly lastPlayedTrainingId: string | null;
  readonly todayKey: string;
  readonly activeDays: readonly string[];
  readonly pageInfo: TrainingUiText | null;
  readonly isPremium: boolean;
  readonly isEnglish: boolean;
  readonly locale?: AppLocale;
  readonly audienceLocale: AppLocale;
  readonly onSelectTraining: (trainingId: string, practiceMode: boolean) => void;
  readonly onOpenRanking: () => void;
  readonly onOpenGoal: () => void;
  readonly onOpenRecords: (trainingId: string) => void;
  readonly onOpenCalendar: (dateKey: string) => void;
  readonly onLocked: () => void;
}

export const TrainingList: React.FC<TrainingListProps> = ({
  categories,
  summaryByTrainingId,
  activeGoalSet,
  goalStageNumber,
  lastPlayedTrainingId,
  todayKey,
  activeDays,
  pageInfo,
  isPremium,
  isEnglish,
  locale,
  audienceLocale,
  onSelectTraining,
  onOpenRanking,
  onOpenGoal,
  onOpenRecords,
  onOpenCalendar,
  onLocked,
}) => {
  const location = useLocation();
  const instrument = useGameStore(state => state.settings.notationInstrumentId);
  const resolvedLocale = resolveFallbackAppLocale(isEnglish, locale);
  const { t } = useTranslation(resolvedLocale, 'game');
  const [infoCategory, setInfoCategory] = useState<TrainingCategoryWithTrainings | null>(null);
  const [showPageInfo, setShowPageInfo] = useState(false);
  const [collapsedCategoryIds, setCollapsedCategoryIds] = useState<ReadonlySet<string>>(() =>
    resolveCollapsedTrainingCategoryIds(
      categories.map((category) => ({
        id: category.id,
        trainingIds: category.trainings.map((training) => training.id),
      })),
      activeGoalSet?.items.map((item) => item.trainingId) ?? [],
      lastPlayedTrainingId,
    ),
  );

  const goalProgress = useMemo(
    () => (activeGoalSet ? computeTrainingGoalProgress(activeGoalSet, summaryByTrainingId) : null),
    [activeGoalSet, summaryByTrainingId],
  );

  const toggleCategory = (categoryId: string): void => {
    setCollapsedCategoryIds((prev) => {
      const next = new Set(prev);
      if (next.has(categoryId)) {
        next.delete(categoryId);
      } else {
        next.add(categoryId);
      }
      return next;
    });
  };

  const pageInfoText = pageInfo
    ? (isEnglish ? pageInfo.textEn : pageInfo.textJa)
    : '';

  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      <div className="mb-6 flex items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-white">{t('training.title')}</h1>
            {pageInfoText && (
              <button
                type="button"
                className="text-indigo-300 hover:text-indigo-200"
                aria-label={t('training.infoAria')}
                onClick={() => setShowPageInfo(true)}
              >
                <FaInfoCircle className="h-4 w-4" />
              </button>
            )}
          </div>
          <p className="mt-1 text-sm text-slate-400">
            {t('training.subtitle')}
          </p>
        </div>
        <button
          type="button"
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
          onClick={onOpenRanking}
        >
          {t('training.ranking')}
        </button>
      </div>

      {activeGoalSet && goalProgress && (
        <TrainingGoalBanner
          title={trainingDisplayTitle(activeGoalSet, audienceLocale)}
          cleared={goalProgress.cleared}
          total={goalProgress.total}
          stageNumber={goalStageNumber}
          isEnglish={isEnglish}
          onClick={onOpenGoal}
        />
      )}

      <TrainingHabitSection
        todayKey={todayKey}
        activeDays={activeDays}
        isEnglish={isEnglish}
        onOpenCalendar={onOpenCalendar}
      />

      <BalloonCategory key={location.key} instrument={instrument} isEnglish={isEnglish} />

      {categories.map((category) => {
        const collapsed = collapsedCategoryIds.has(category.id);
        return (
          <section key={category.id} className="mb-8">
            <button
              type="button"
              className="mb-3 flex w-full items-center gap-2 text-left"
              aria-expanded={!collapsed}
              onClick={() => toggleCategory(category.id)}
            >
              {collapsed ? (
                <FaChevronRight className="h-3 w-3 shrink-0 text-indigo-300" />
              ) : (
                <FaChevronDown className="h-3 w-3 shrink-0 text-indigo-300" />
              )}
              <h2 className="text-lg font-semibold text-indigo-200">
                {trainingDisplayTitle(category, audienceLocale)}
                {!category.isFree && !isPremium && (
                  <span className="ml-2 text-xs text-amber-300">{t('training.premiumBadge')}</span>
                )}
              </h2>
              {(isEnglish ? category.descriptionEn : category.descriptionJa) && (
                <span
                  role="button"
                  tabIndex={0}
                  className="text-indigo-300 hover:text-indigo-200"
                  aria-label={t('training.categoryInfoAria')}
                  onClick={(event) => {
                    event.stopPropagation();
                    setInfoCategory(category);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      event.stopPropagation();
                      setInfoCategory(category);
                    }
                  }}
                >
                  <FaInfoCircle className="h-4 w-4" />
                </span>
              )}
            </button>
            {!collapsed && (
              <ul className="space-y-2">
                {category.trainings.map((training) => {
                  const locked = !category.isFree && !isPremium;
                  const summary = summaryByTrainingId.get(training.id);
                  return (
                    <li
                      key={training.id}
                      className={cn(
                        'rounded-xl border border-slate-700 bg-slate-900/80 p-4',
                        locked && 'opacity-70',
                      )}
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-white">{trainingDisplayTitle(training, audienceLocale)}</p>
                          <div className="mt-1">
                            {summary ? (
                              <TrainingBestBadges
                                bestScore={summary.bestScore}
                                bestRank={summary.bestRank}
                                rankPosition={summary.rankPosition}
                                isEnglish={isEnglish}
                                compact
                              />
                            ) : (
                              <p className="text-xs text-slate-400">
                                {t('training.noRecordYet')}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="flex shrink-0 flex-nowrap gap-2">
                          <button
                            type="button"
                            className="whitespace-nowrap rounded-lg bg-slate-700 px-3 py-2 text-sm text-white hover:bg-slate-600"
                            onClick={() => (locked ? onLocked() : onSelectTraining(training.id, true))}
                          >
                            {t('controls.practice')}
                          </button>
                          <button
                            type="button"
                            className="whitespace-nowrap rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
                            onClick={() => (locked ? onLocked() : onSelectTraining(training.id, false))}
                          >
                            {t('controls.performance')}
                          </button>
                          <button
                            type="button"
                            className="whitespace-nowrap rounded-lg border border-slate-600 px-3 py-2 text-sm text-slate-200 hover:bg-slate-800"
                            onClick={() => onOpenRecords(training.id)}
                          >
                            {t('training.records')}
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}

      {infoCategory && (
        <TrainingInfoModal
          title={trainingDisplayTitle(infoCategory, audienceLocale)}
          description={isEnglish ? infoCategory.descriptionEn : infoCategory.descriptionJa}
          closeAriaLabel={t('controls.close')}
          onClose={() => setInfoCategory(null)}
        />
      )}

      {showPageInfo && pageInfoText && (
        <TrainingInfoModal
          title={t('training.title')}
          description={pageInfoText}
          closeAriaLabel={t('controls.close')}
          onClose={() => setShowPageInfo(false)}
        />
      )}
    </div>
  );
};
