import React, { useEffect } from 'react';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';
import { createPortal } from 'react-dom';
import { useTranslation } from '@/i18n/useTranslation';
import type { AppLocale } from '@/i18n/locales';
import type { CoachingCompletionStatus } from '@/platform/supabaseCoachingHub';

interface CoachingStepCelebrationModalProps {
  readonly stepNumber: number;
  readonly completionStatus: CoachingCompletionStatus;
  readonly isEnglishCopy: boolean;
  readonly locale?: AppLocale;
  readonly onFinish: () => void;
  readonly onContinuePractice: () => void;
}

const CoachingStepCelebrationModal: React.FC<CoachingStepCelebrationModalProps> = ({
  stepNumber,
  completionStatus,
  isEnglishCopy,
  locale,
  onFinish,
  onContinuePractice,
}) => {
  const resolvedLocale = resolveFallbackAppLocale(isEnglishCopy, locale);
  const { t } = useTranslation(resolvedLocale, 'coaching');
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        onFinish();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onFinish]);

  if (typeof document === 'undefined') {
    return null;
  }

  const isPartial = completionStatus === 'partial';
  const heading = isPartial
    ? t('celebration.partialHeading', { step: stepNumber })
    : t('celebration.clearedHeading', { step: stepNumber });

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="coaching-step-celebration-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-600 bg-slate-900 p-6 text-center shadow-2xl space-y-5">
        <div className="flex justify-center">
          <span
            className={
              isPartial
                ? 'inline-flex h-14 w-14 items-center justify-center rounded-full border-2 border-amber-400/70 bg-amber-500/15 text-2xl font-extrabold text-amber-300'
                : 'inline-flex h-14 w-14 items-center justify-center rounded-full border-2 border-emerald-400/70 bg-emerald-500/15 text-2xl font-extrabold text-emerald-300'
            }
            aria-hidden
          >
            {isPartial ? '△' : '○'}
          </span>
        </div>

        <div className="space-y-2">
          <h2 id="coaching-step-celebration-title" className="text-xl font-extrabold text-white">
            {heading}
          </h2>
          <p className="text-sm text-gray-200">
            {t('celebration.greatJob')}
          </p>
          {isPartial ? (
            <p className="text-xs text-amber-200/90">
              {t('celebration.partialHint')}
            </p>
          ) : null}
        </div>

        <div className="flex flex-col gap-2.5 pt-1">
          <button
            type="button"
            className="btn bg-violet-600 hover:bg-violet-500 border-0 text-white font-bold w-full"
            onClick={onContinuePractice}
          >
            {t('celebration.practiceMore')}
          </button>
          <button
            type="button"
            className="btn btn-outline border-slate-600 text-gray-200 hover:bg-slate-800 w-full"
            onClick={onFinish}
          >
            {t('celebration.finishPractice')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default CoachingStepCelebrationModal;
