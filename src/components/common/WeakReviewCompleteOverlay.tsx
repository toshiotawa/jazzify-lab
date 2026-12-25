import React from 'react';
import type { AppLocale } from '@/i18n/locales';
import { useTranslation } from '@/i18n/useTranslation';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';

interface WeakReviewCompleteOverlayProps {
  readonly title?: string;
  readonly subtitle: string;
  readonly summaryText: string;
  readonly isEnglishCopy: boolean;
  readonly locale?: AppLocale;
  readonly onRetry: () => void;
  readonly onFinish: () => void;
  readonly testId?: string;
}

export const WeakReviewCompleteOverlay: React.FC<WeakReviewCompleteOverlayProps> = ({
  title,
  subtitle,
  summaryText,
  isEnglishCopy,
  locale,
  onRetry,
  onFinish,
  testId = 'weak-review-complete-overlay',
}) => {
  const { t } = useTranslation(resolveFallbackAppLocale(isEnglishCopy, locale), 'game');
  const heading = title ?? t('weakReview.heading');
  const retryLabel = t('weakReview.retry');
  const finishLabel = t('weakReview.finish');

  return (
    <div
      data-testid={testId}
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-4"
    >
      <div className="w-full max-w-md rounded-2xl bg-gradient-to-b from-indigo-950 to-slate-900 p-8 text-center shadow-2xl">
        <p className="text-sm uppercase tracking-widest text-amber-300">
          {t('weakReview.eyebrow')}
        </p>
        <h2 className="mt-2 text-3xl font-black text-white">{heading}</h2>
        <p className="mt-2 break-words text-base font-semibold text-indigo-200">{subtitle}</p>
        <p className="mt-4 rounded-xl bg-white/5 px-4 py-3 text-sm font-medium text-slate-200">
          {summaryText}
        </p>

        <div className="mt-8 grid grid-cols-2 gap-3">
          <button
            type="button"
            className="rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-500"
            onClick={onRetry}
          >
            {retryLabel}
          </button>
          <button
            type="button"
            className="rounded-xl bg-slate-700 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-600"
            onClick={onFinish}
          >
            {finishLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
