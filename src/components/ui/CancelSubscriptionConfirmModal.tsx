import React from 'react';
import { createPortal } from 'react-dom';
import { FaTimes } from 'react-icons/fa';
import type { AppLocale } from '@/i18n/locales';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';
import { useTranslation } from '@/i18n/useTranslation';

export interface CancelSubscriptionConfirmModalProps {
  open: boolean;
  periodEndLabel: string | null;
  pendingPlanCode: string | null;
  productKind?: 'premium' | 'coaching';
  hasBundledCoaching?: boolean;
  isEnglishCopy: boolean;
  locale?: AppLocale;
  loading: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

const CancelSubscriptionConfirmModal: React.FC<CancelSubscriptionConfirmModalProps> = ({
  open,
  periodEndLabel,
  pendingPlanCode,
  productKind = 'premium',
  hasBundledCoaching = false,
  isEnglishCopy,
  locale,
  loading,
  onClose,
  onConfirm,
}) => {
  const effectiveLocale: AppLocale = resolveFallbackAppLocale(isEnglishCopy, locale);
  const { t: tBilling } = useTranslation(effectiveLocale, 'billing');
  const { t: tCommon } = useTranslation(effectiveLocale, 'common');

  if (!open) return null;

  const isCoaching = productKind === 'coaching';

  const title = isCoaching
    ? tBilling('cancelModal.titleCoaching')
    : tBilling('cancelModal.titlePremium');

  const bodyLines = isCoaching
    ? [
        tBilling('cancelModal.coachingBody'),
        periodEndLabel ? tBilling('cancelModal.coachingAccessUntil', { date: periodEndLabel }) : null,
      ]
    : [
        tBilling('cancelModal.premiumBody'),
        hasBundledCoaching ? tBilling('cancelModal.bundledCoachingEnds') : null,
        periodEndLabel ? tBilling('cancelModal.accessUntil', { date: periodEndLabel }) : null,
        pendingPlanCode ? tBilling('cancelModal.pendingPlanCancelled') : null,
      ];

  const cancelLabel = tBilling('cancelModal.keepSubscription');
  const confirmLabel = isCoaching
    ? tBilling('cancelModal.confirmCoaching')
    : tBilling('cancelModal.confirmPremium');
  const closeLabel = tCommon('common.close');

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4 py-6 overflow-y-auto">
      <button
        type="button"
        aria-label={closeLabel}
        className="absolute inset-0 bg-black/75 backdrop-blur-sm"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="cancel-subscription-title"
        className="relative w-full max-w-md rounded-2xl border border-red-700/35 bg-gradient-to-b from-slate-900 via-slate-900 to-slate-950 p-6 text-white shadow-2xl my-auto"
      >
        <button
          type="button"
          aria-label={closeLabel}
          className="absolute top-3 right-3 p-1.5 rounded-full text-gray-500 hover:text-gray-300 hover:bg-slate-800/80 transition-colors"
          onClick={onClose}
        >
          <FaTimes className="w-3.5 h-3.5" />
        </button>

        <h2 id="cancel-subscription-title" className="text-lg font-semibold text-gray-100 pr-8">
          {title}
        </h2>

        <div className="mt-4 space-y-2 text-sm text-gray-300">
          {bodyLines.filter((line): line is string => line !== null).map(line => (
            <p key={line}>{line}</p>
          ))}
        </div>

        <div className="mt-6 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            disabled={loading}
            onClick={onClose}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-outline text-red-300 border-red-700/50 hover:bg-red-900/30"
            disabled={loading}
            onClick={onConfirm}
          >
            {loading ? tCommon('common.processing') : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default CancelSubscriptionConfirmModal;
