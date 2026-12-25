import React from 'react';
import type { AppLocale } from '@/i18n/locales';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';
import { useTranslation } from '@/i18n/useTranslation';
import { FaChevronRight } from 'react-icons/fa';
import {
  defenseBlockCompleteBodyCopy,
  defenseBlockCompleteTrainingLabel,
  defenseBlockCompleteTrialLabel,
} from '@/utils/defenseTrainingGuidance';

interface DefenseBlockCompleteModalProps {
  isEnglishCopy: boolean;
  locale?: AppLocale;
  onPremium: () => void;
  onTraining: () => void;
  onDismiss: () => void;
}

export const DefenseBlockCompleteModal: React.FC<DefenseBlockCompleteModalProps> = ({
  isEnglishCopy,
  locale,
  onPremium,
  onTraining,
  onDismiss,
}) => {
  const resolvedLocale = resolveFallbackAppLocale(isEnglishCopy, locale);
  const { t } = useTranslation(resolvedLocale, 'game');
  const label = t('defense.floor1Complete');
  const heading = t('defense.floor1ClearedBody');
  const nextLabel = t('defense.nextUp');
  const nextTitle = t('defense.floor2');
  const nextBody = t('defense.unlockFloor2Body');
  const stayLabel = t('controls.backToMap');

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60"
      role="presentation"
    >
      <button
        type="button"
        className="absolute inset-0 cursor-default"
        aria-label={t('defense.closeDialog')}
        onClick={onDismiss}
      />
      <div
        className="relative mx-4 max-w-md rounded-xl border border-slate-600 bg-slate-800 p-6 shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="defense-block-complete-title"
      >
        <div className="mb-5 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-300">
            {label}
          </p>
          <h3 id="defense-block-complete-title" className="mt-3 text-xl font-bold text-white">
            {heading}
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-gray-300">
            {defenseBlockCompleteBodyCopy(isEnglishCopy)}
          </p>
        </div>

        <div className="mb-5 rounded-lg border border-slate-600/80 bg-slate-900/70 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-300">
            {nextLabel}
          </p>
          <p className="mt-2 text-base font-semibold text-white">{nextTitle}</p>
          <p className="mt-2 text-sm leading-relaxed text-gray-300">{nextBody}</p>
        </div>

        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={onPremium}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-green-600 px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-green-500"
          >
            {defenseBlockCompleteTrialLabel(isEnglishCopy)}
            <FaChevronRight className="h-3 w-3" aria-hidden />
          </button>
          <button
            type="button"
            onClick={onTraining}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-500 bg-slate-700 px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-slate-600"
          >
            {defenseBlockCompleteTrainingLabel(isEnglishCopy)}
            <FaChevronRight className="h-3 w-3" aria-hidden />
          </button>
          <button
            type="button"
            onClick={onDismiss}
            className="text-sm text-gray-400 transition-colors hover:text-gray-300"
          >
            {stayLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
