import React from 'react';
import { createPortal } from 'react-dom';
import { FaTimes } from 'react-icons/fa';
import {
  formatBillingAmountLabel,
  formatAmountForCurrency,
  PREMIUM_PRICING_JPY,
  PREMIUM_PRICING_USD,
} from '@/utils/premiumPricing';
import type { BillingCurrency } from '@/utils/billingCurrency';
import type { AppLocale } from '@/i18n/locales';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';
import { useTranslation } from '@/i18n/useTranslation';

export interface PlanChangeConfirmModalProps {
  open: boolean;
  target: 'monthly' | 'yearly';
  periodEndLabel: string | null;
  isEnglishCopy: boolean;
  locale?: AppLocale;
  billingCurrency?: BillingCurrency;
  provider?: string | null;
  loading: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

const PlanChangeConfirmModal: React.FC<PlanChangeConfirmModalProps> = ({
  open,
  target,
  periodEndLabel,
  isEnglishCopy,
  locale,
  billingCurrency = 'JPY',
  provider = null,
  loading,
  onClose,
  onConfirm,
}) => {
  const effectiveLocale: AppLocale = resolveFallbackAppLocale(isEnglishCopy, locale);
  const { t: tBilling } = useTranslation(effectiveLocale, 'billing');
  const { t: tCommon } = useTranslation(effectiveLocale, 'common');

  if (!open) return null;

  const targetPlanCode = target === 'yearly' ? 'core_yearly' : 'core_monthly';
  const targetInterval = tBilling(
    target === 'yearly' ? 'planChange.intervalYearly' : 'planChange.intervalMonthly',
  );
  const currentInterval = tBilling(
    target === 'yearly' ? 'planChange.intervalMonthly' : 'planChange.intervalYearly',
  );

  const nextBillingLabel = formatBillingAmountLabel(
    targetPlanCode,
    effectiveLocale,
    billingCurrency,
  );

  const periodEnd = periodEndLabel ?? tBilling('planChange.nextRenewalFallback');
  const providerName = provider === 'stripe' ? 'Stripe' : 'Lemon Squeezy';

  const title = tBilling('planChange.title', { target: targetInterval });

  const bodyLines = [
    tBilling('planChange.currentStaysActive', { current: currentInterval, date: periodEnd }),
    tBilling('planChange.switchOnRenewal', { target: targetInterval }),
    nextBillingLabel ? tBilling('planChange.nextCharge', { amount: nextBillingLabel }) : null,
    target === 'monthly' ? tBilling('planChange.cannotSwitchBackYearly') : null,
    tBilling('planChange.noChargeToday'),
  ];

  const cancelLabel = tCommon('common.cancel');
  const confirmLabel = tBilling('planChange.confirm', { target: targetInterval });
  const closeLabel = tCommon('common.close');

  const currencyNote =
    billingCurrency === 'USD'
      ? tBilling('planChange.usdNote', {
          amount: formatAmountForCurrency(PREMIUM_PRICING_USD.monthly, 'USD'),
          provider: providerName,
        })
      : tBilling('planChange.jpyNote', {
          amount: `¥${PREMIUM_PRICING_JPY.monthly.toLocaleString('en-US')}`,
          provider: providerName,
        });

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
        aria-labelledby="plan-change-title"
        className="relative w-full max-w-md rounded-2xl border border-blue-700/35 bg-gradient-to-b from-slate-900 via-slate-900 to-slate-950 p-6 text-white shadow-2xl my-auto"
      >
        <button
          type="button"
          aria-label={closeLabel}
          className="absolute top-3 right-3 p-1.5 rounded-full text-gray-500 hover:text-gray-300 hover:bg-slate-800/80 transition-colors"
          onClick={onClose}
        >
          <FaTimes className="w-3.5 h-3.5" />
        </button>

        <h2 id="plan-change-title" className="text-lg font-semibold text-gray-100 pr-8">
          {title}
        </h2>

        <div className="mt-4 space-y-2 text-sm text-gray-300">
          {bodyLines
            .filter((line): line is string => line !== null)
            .map((line) => (
              <p key={line}>{line}</p>
            ))}
        </div>

        <p className="mt-3 text-xs text-gray-500">{currencyNote}</p>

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
            className="btn btn-sm btn-primary"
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

export default PlanChangeConfirmModal;
