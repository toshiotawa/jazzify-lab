import React from 'react';
import { useTranslation } from '@/i18n/useTranslation';
import type { AppLocale } from '@/i18n/locales';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';

export interface QuestReadyToCompleteModalProps {
  isEnglishCopy: boolean;
  locale?: AppLocale;
  hasOptionalRemaining?: boolean;
  optionalTaskTitle?: string;
  onComplete: () => void;
  onLater: () => void;
  onTryOptionalTask?: () => void;
}

export const QuestReadyToCompleteModal: React.FC<QuestReadyToCompleteModalProps> = ({
  isEnglishCopy,
  locale,
  hasOptionalRemaining = false,
  optionalTaskTitle,
  onComplete,
  onLater,
  onTryOptionalTask,
}) => {
  const resolvedLocale = resolveFallbackAppLocale(isEnglishCopy, locale);
  const { t } = useTranslation(resolvedLocale, 'learning');
  const heading = hasOptionalRemaining ? t('quests.readyTitleOptional') : t('quests.readyTitleAll');
  const body = hasOptionalRemaining ? t('quests.readyBodyOptional') : t('quests.readyBodyAll');
  const completeLabel = t('quests.completeQuest');
  const laterLabel = t('quests.later');
  const tryOptionalLabel = hasOptionalRemaining ? t('quests.tryOptionalTask') : undefined;
  const showOptionalTaskButton = Boolean(hasOptionalRemaining && onTryOptionalTask && tryOptionalLabel);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60"
      role="presentation"
    >
      <button
        type="button"
        className="absolute inset-0 cursor-default"
        aria-label={t('quests.closeDialog')}
        onClick={onLater}
      />
      <div
        className="relative mx-4 max-w-sm rounded-xl border border-slate-600 bg-slate-800 p-6 shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="quest-ready-to-complete-modal-title"
      >
        <div className="mb-4 text-center">
          <div className="mb-2 text-4xl" aria-hidden>
            🎉
          </div>
          <h3 id="quest-ready-to-complete-modal-title" className="text-xl font-bold text-white">
            {heading}
          </h3>
          <p className="mt-2 text-sm text-gray-300">{body}</p>
          {optionalTaskTitle && showOptionalTaskButton ? (
            <p className="mt-1 text-sm font-medium text-blue-300">{optionalTaskTitle}</p>
          ) : null}
        </div>
        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={onComplete}
            className="w-full rounded-xl bg-gradient-to-r from-emerald-600 to-green-600 px-4 py-4 text-base font-bold text-white shadow-lg ring-2 ring-emerald-400/50 transition-colors hover:from-emerald-500 hover:to-green-500"
          >
            {completeLabel}
          </button>
          {showOptionalTaskButton ? (
            <button
              type="button"
              onClick={onTryOptionalTask}
              className="w-full rounded-lg bg-slate-700 px-4 py-3 text-sm font-medium text-gray-200 transition-colors hover:bg-slate-600 hover:text-white"
            >
              {tryOptionalLabel}
            </button>
          ) : null}
          <button
            type="button"
            onClick={onLater}
            className="w-full rounded-lg bg-slate-700 px-4 py-2 text-sm text-gray-300 transition-colors hover:bg-slate-600 hover:text-white"
          >
            {laterLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export default QuestReadyToCompleteModal;
