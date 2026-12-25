import React from 'react';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';
import type { AppLocale } from '@/i18n/locales';
import { useTranslation } from '@/i18n/useTranslation';

interface DefenseEndlessContinueModalProps {
  readonly isEnglishCopy: boolean;
  readonly locale?: AppLocale;
  readonly starRankLabel: string;
  readonly onContinueEndless: () => void;
  readonly onFinish: () => void;
}

export const DefenseEndlessContinueModal: React.FC<DefenseEndlessContinueModalProps> = ({
  isEnglishCopy,
  locale,
  starRankLabel,
  onContinueEndless,
  onFinish,
}) => {
  const resolvedLocale = resolveFallbackAppLocale(isEnglishCopy, locale);
  const { t } = useTranslation(resolvedLocale, 'game');
  return (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4">
    <div className="w-full max-w-md rounded-2xl border border-amber-400/40 bg-slate-900 p-6 text-center shadow-xl">
      <p className="text-lg font-bold text-amber-200">
        {t('defense.stageClear')}
      </p>
      <p className="mt-2 text-2xl tracking-widest text-white">{starRankLabel}</p>
      <p className="mt-4 text-sm text-slate-200">
        {t('defense.endlessPrompt')}
      </p>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
        <button
          type="button"
          className="rounded-xl bg-amber-400 px-5 py-3 text-sm font-bold text-slate-900"
          onClick={onContinueEndless}
        >
          {t('controls.yes')}
        </button>
        <button
          type="button"
          className="rounded-xl border border-slate-500 px-5 py-3 text-sm font-semibold text-slate-100"
          onClick={onFinish}
        >
          {t('controls.no')}
        </button>
      </div>
    </div>
  </div>
);
};