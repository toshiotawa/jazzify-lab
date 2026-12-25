import React from 'react';
import type { AppLocale } from '@/i18n/locales';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';
import { useTranslation } from '@/i18n/useTranslation';
import { FaCheck } from 'react-icons/fa';

export type DefenseTutorialSaveStatus = 'idle' | 'saving' | 'saved' | 'error';

interface DefenseTutorialClearModalProps {
  readonly isEnglishCopy: boolean;
  readonly locale?: AppLocale;
  readonly fromLesson: boolean;
  readonly fromPlayMap: boolean;
  readonly saveStatus: DefenseTutorialSaveStatus;
  readonly onDone: () => void;
  readonly onKeepAdjusting: () => void;
}

export const DefenseTutorialClearModal: React.FC<DefenseTutorialClearModalProps> = ({
  isEnglishCopy,
  locale,
  fromLesson,
  fromPlayMap,
  saveStatus,
  onDone,
  onKeepAdjusting,
}) => {
  const resolvedLocale = resolveFallbackAppLocale(isEnglishCopy, locale);
  const { t } = useTranslation(resolvedLocale, 'game');
  const doneLabel = (() => {
    if (isEnglishCopy) {
      if (fromLesson) return 'Done and return to quest';
      if (fromPlayMap) return 'Done and return to map';
      return 'Done';
    }
    if (fromLesson) return t('defenseTut.doneToQuest');
    if (fromPlayMap) return t('defenseTut.doneToMap');
    return t('defenseTut.done');
  })();

  const saveStatusLine = (() => {
    if (saveStatus === 'saving') {
      return t('defenseTut.savingProgress');
    }
    if (saveStatus === 'saved') {
      return t('defenseTut.progressSaved');
    }
    if (saveStatus === 'error') {
      return t('defenseTut.saveFailed');
    }
    return null;
  })();

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center bg-slate-950 px-4 py-8">
      <div
        className="w-full max-w-sm rounded-xl border border-emerald-500/30 bg-slate-900 p-6 text-center shadow-xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="defense-tutorial-clear-title"
      >
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/20">
          <FaCheck className="text-2xl text-emerald-400" aria-hidden />
        </div>
        <h2 id="defense-tutorial-clear-title" className="mt-4 text-2xl font-bold text-emerald-400">
          {t('defense.clear')}
        </h2>
        <p className="mt-3 text-sm text-slate-200">
          {t('defenseTut.clearBody')}
        </p>
        {saveStatusLine ? (
          <p className="mt-2 text-xs text-slate-400">{saveStatusLine}</p>
        ) : null}
        <div className="mt-6 flex flex-col gap-3">
          <button
            type="button"
            className="rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
            onClick={onDone}
            disabled={saveStatus === 'saving'}
          >
            {doneLabel}
          </button>
          <button
            type="button"
            className="rounded-lg border border-slate-600 bg-slate-800 px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-700"
            onClick={onKeepAdjusting}
          >
            {t('defenseTut.keepAdjusting')}
          </button>
        </div>
      </div>
    </div>
  );
};