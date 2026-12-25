import React from 'react';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';
import { useTranslation } from '@/i18n/useTranslation';

import type { AppLocale } from '@/i18n/locales';
import { clampDefenseCallResponseTierLevel } from '@/game/defense/defenseCallResponseTier';
import type { DefenseStage } from '@/game/defense/defenseTypes';
import { defenseStageDisplayTitle } from '@/utils/defenseCopy';

interface DefenseRunPrepPanelProps {
  readonly stage: DefenseStage;
  readonly isEnglishCopy: boolean;
  readonly audienceLocale: AppLocale;
  readonly bestStarRank?: 1 | 2 | 3 | null;
  readonly bestEndlessEnemiesDefeated?: number | null;
  readonly onStartPractice: () => void;
  readonly onStartPerformance: () => void;
}

export const DefenseRunPrepPanel: React.FC<DefenseRunPrepPanelProps> = ({
  stage,
  isEnglishCopy,
  audienceLocale,
  bestStarRank = null,
  bestEndlessEnemiesDefeated = null,
  onStartPractice,
  onStartPerformance,
}) => {
  const resolvedLocale = resolveFallbackAppLocale(isEnglishCopy, audienceLocale);
  const { t } = useTranslation(resolvedLocale, 'game');
  const stageTitle = defenseStageDisplayTitle(stage, audienceLocale);
  const tierLevel = clampDefenseCallResponseTierLevel(stage.difficultyLevel);
  const earnedStars = bestStarRank ?? 0;

  return (
    <section className="rounded-xl border border-slate-700 bg-slate-900/80 p-4">
      <div className="font-semibold">{stageTitle}</div>
      <div className="mt-1 text-xs text-amber-200/80">
        Lv.{tierLevel}
        {' · '}
        {t('survival.statHp')} {stage.playerHp}
      </div>
      <div className="mt-3 rounded-lg border border-slate-600/60 bg-black/25 p-3 text-left">
        <p className="text-[10px] font-bold tracking-wider text-slate-400">
          {t('defense.starRank')}
        </p>
        <p className="mt-1 text-xs text-slate-300" aria-label={t('defense.starsAria', { count: earnedStars })}>
          {[1, 2, 3].map((index) => (
            <span
              key={index}
              className={index <= earnedStars ? 'text-amber-300' : 'text-slate-500'}
            >
              {index <= earnedStars ? '★' : '☆'}
            </span>
          ))}
        </p>
        <p className="mt-3 text-[10px] font-bold tracking-wider text-slate-400">
          {t('defense.endlessMode')}
        </p>
        <p className="mt-1 text-xs text-amber-100">
          {t('defense.yourBestKo')}
          <span className="font-bold tabular-nums">
            {bestEndlessEnemiesDefeated ?? '—'}
          </span>
        </p>
      </div>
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