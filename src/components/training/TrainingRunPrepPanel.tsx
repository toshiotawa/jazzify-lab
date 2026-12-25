import React from 'react';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';
import { useTranslation } from '@/i18n/useTranslation';

import type { TrainingRow } from '@/game/training/trainingTypes';
import type { AppLocale } from '@/i18n/locales';
import { trainingDisplayTitle } from '@/utils/trainingCopy';

interface TrainingRunPrepPanelProps {
  readonly training: TrainingRow;
  readonly isEnglish: boolean;
  readonly locale?: AppLocale;
  readonly audienceLocale: AppLocale;
  readonly onStartPractice: () => void;
  readonly onStartPerformance: () => void;
}

export const TrainingRunPrepPanel: React.FC<TrainingRunPrepPanelProps> = ({
  training,
  isEnglish,
  locale,
  audienceLocale,
  onStartPractice,
  onStartPerformance,
}) => {
  const resolvedLocale = resolveFallbackAppLocale(isEnglish, locale);
  const { t } = useTranslation(resolvedLocale, 'game');
  const title = trainingDisplayTitle(training, audienceLocale);
  const description = t('training.runPrepDesc');

  return (
    <section className="rounded-xl border border-slate-700 bg-slate-900/80 p-4">
      <div className="font-semibold">{title}</div>
      <p className="mt-3 text-sm text-slate-300">{description}</p>
      <div className="mt-4 flex gap-2">
        <button
          type="button"
          className="rounded-lg bg-emerald-700 px-4 py-2 text-sm hover:bg-emerald-600"
          onClick={onStartPractice}
        >
          {t('controls.practice')}
        </button>
        <button
          type="button"
          className="rounded-lg bg-indigo-700 px-4 py-2 text-sm hover:bg-indigo-600"
          onClick={onStartPerformance}
        >
          {t('controls.performance')}
        </button>
      </div>
    </section>
  );
};
