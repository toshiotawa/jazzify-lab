import React, { useMemo } from 'react';

import { TrainingGoalArtCard } from '@/components/training/TrainingGoalArtCard';
import {
  computeTrainingGoalProgress,
  trainingGoalStageNumber,
} from '@/game/training/trainingGoalProgress';
import type { TrainingGoalSet, TrainingScoreSummary } from '@/game/training/trainingTypes';
import { cn } from '@/utils/cn';
import type { AppLocale } from '@/i18n/locales';
import { useTranslation } from '@/i18n/useTranslation';
import { trainingDisplayTitle } from '@/utils/trainingCopy';

interface TrainingGoalListPageProps {
  readonly goalSets: readonly TrainingGoalSet[];
  readonly activeGoalSetId: string | null;
  readonly summaryByTrainingId: ReadonlyMap<string, TrainingScoreSummary>;
  readonly isEnglish: boolean;
  readonly audienceLocale: AppLocale;
  readonly onBack: () => void;
  readonly onSelectGoal: (goalSetId: string) => void;
}

export const TrainingGoalListPage: React.FC<TrainingGoalListPageProps> = ({
  goalSets,
  activeGoalSetId,
  summaryByTrainingId,
  isEnglish: _isEnglish,
  audienceLocale,
  onBack,
  onSelectGoal,
}) => {
  const { t } = useTranslation(audienceLocale, 'game');
  const sortedSets = useMemo(() => {
    const activeId = activeGoalSetId ?? goalSets[0]?.id ?? null;
    const active = activeId ? goalSets.find((set) => set.id === activeId) : null;
    const others = goalSets.filter((set) => set.id !== activeId);
    return active ? [active, ...others] : goalSets;
  }, [goalSets, activeGoalSetId]);

  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      <button type="button" className="mb-4 text-sm text-indigo-300 underline" onClick={onBack}>
        {t('controls.back')}
      </button>

      <h1 className="mb-6 text-2xl font-bold text-white">
        {t('training.goalSets')}
      </h1>

      <ul className="space-y-3">
        {sortedSets.map((goalSet, index) => {
          const progress = computeTrainingGoalProgress(goalSet, summaryByTrainingId);
          const isActive = index === 0;
          const stageNumber = trainingGoalStageNumber(goalSets, goalSet.id);
          return (
            <li key={goalSet.id}>
              <TrainingGoalArtCard
                stageNumber={stageNumber}
                minHeightClassName="min-h-[120px]"
                className={cn(isActive && 'border-indigo-400/60')}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    {isActive && (
                      <p className="mb-1 text-xs font-medium uppercase tracking-wider text-indigo-200">
                        {t('training.currentGoal')}
                      </p>
                    )}
                    <p className="font-semibold text-white">
                      {trainingDisplayTitle(goalSet, audienceLocale)}
                    </p>
                    <p className="mt-1 text-sm tabular-nums text-indigo-100">
                      {progress.percent}% ({progress.cleared}/{progress.total})
                    </p>
                  </div>
                  {!isActive && (
                    <button
                      type="button"
                      className="shrink-0 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
                      onClick={() => onSelectGoal(goalSet.id)}
                    >
                      {t('training.switch')}
                    </button>
                  )}
                </div>
              </TrainingGoalArtCard>
            </li>
          );
        })}
      </ul>
    </div>
  );
};
