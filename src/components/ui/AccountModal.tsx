import React, { useEffect, useState, useCallback } from 'react';

import { FaSyncAlt } from 'react-icons/fa';

import { useAuthStore } from '@/stores/authStore';

import { useGeoStore } from '@/stores/geoStore';

import { useToastStore } from '@/stores/toastStore';

import { getSupabaseClient } from '@/platform/supabaseClient';

import GameHeader from '@/components/ui/GameHeader';

import {
  LOCALE_CONFIGS,
  PUBLISHED_LOCALES,
  normalizeAppLocale,
  type AppLocale,
} from '@/i18n/locales';
import { useTranslation } from '@/i18n/useTranslation';
import {
  persistPreferredLocale,
  resolveAudienceLocale,
  shouldUseEnglishCopy,
} from '@/utils/globalAudience';

import {
  TIMEZONE_OPTIONS,
  detectBrowserTimezone,
  resolveUserTimezone,
} from '@/utils/trainingActivity';

import { canAccessCoaching } from '@/utils/coachingAccess';
import { takeCheckoutReturn } from '@/utils/checkoutReturn';
import { resolveSalesPlan } from '@/utils/salesPlan';

import { useBillingAwareMembership } from '@/utils/useBillingAwareMembership';

import { hasLemonBillingHistory, hasNonExpiredBillingProvider } from '@/utils/membershipDisplay';

import { navigateToInAppPricing } from '@/utils/inAppPricingPath';

import {
  changeLemonPlan,
  cancelPendingLemonPlanChange,
  fetchLemonBillingLink,
  fetchLemonInvoices,
  type LemonInvoiceItem,
} from '@/utils/lemonBillingClient';

import {
  cancelPendingStripePlanChange,
  changeStripePlan,
  fetchCheckoutRejectionForSession,
  fetchStripeBillingLink,
  syncBillingRegion,
  type CheckoutRegionRejectionInfo,
} from '@/utils/stripeBillingClient';

import {
  cancelSubscriptionForProvider,
  fetchPaymentMethodLinkForProvider,
  resumeSubscriptionForProvider,
} from '@/utils/webBillingActions';

import PlanChangeConfirmModal from '@/components/ui/PlanChangeConfirmModal';

import CancelSubscriptionConfirmModal from '@/components/ui/CancelSubscriptionConfirmModal';

import { getPlanIntervalLabel } from '@/utils/membershipDisplay';

import { formatBillingAmountValue } from '@/utils/premiumPricing';

import {
  applyOptimisticBillingAfterResume,
  nextBillingAmountFromPayload,
} from '@/utils/billingStatusClient';

import {
  hasBillingRegionMismatch,
  isWebCheckoutBlockedByTaxRegion,
  resolveDisplayBillingCurrency,
  resolveEffectiveBillingCountry,
} from '@/utils/billingCurrency';
import { getIntlLocale } from '@/i18n/locales';
import {
  normalizeIsoCountryCode,
} from '@/utils/managedPaymentsCountries';

import { useAppRouteOpen } from '@/hooks/useAppRouteOpen';

import { trackMetaStartTrial } from '@/utils/analytics/metaPixel';
import { refreshBillingStatusPayload } from '@/utils/billingStatusClient';

import { isIOSWebView } from '@/utils/iosbridge';

/**

 * #account ハッシュまたは /main/account で表示されるアカウントページ

 */

const AccountPage: React.FC = () => {
  const {
    profile,

    logout,

    updateEmail,

    verifyEmailChangeOtp,

    updateNickname,

    emailChangeStatus,

    clearEmailChangeStatus,

    session,
  } = useAuthStore();

  const pushToast = useToastStore((state) => state.push);

  const open = useAppRouteOpen({
    hash: (_base, rawHash) => rawHash.startsWith('#account'),

    path: '/main/account',
  });

  const [newEmail, setNewEmail] = useState('');

  const [emailUpdating, setEmailUpdating] = useState(false);

  const [emailMessage, setEmailMessage] = useState('');

  const [preferredLocale, setPreferredLocale] = useState<AppLocale>(
    () => profile?.preferred_locale ?? resolveAudienceLocale(),
  );

  const [localeSaving, setLocaleSaving] = useState(false);

  const [timezoneValue, setTimezoneValue] = useState(
    () => profile?.timezone ?? resolveUserTimezone(profile),
  );

  const [timezoneSaving, setTimezoneSaving] = useState(false);

  const [nicknameEditing, setNicknameEditing] = useState(false);

  const [nicknameValue, setNicknameValue] = useState('');

  const [nicknameSaving, setNicknameSaving] = useState(false);

  /** メール変更 OTP 待ちの新メールアドレス（null なら未送信） */

  const [emailChangePendingAddress, setEmailChangePendingAddress] = useState<string | null>(null);

  const [emailOtpCode, setEmailOtpCode] = useState('');

  const [emailOtpVerifying, setEmailOtpVerifying] = useState(false);

  const [checkoutRejection, setCheckoutRejection] = useState<CheckoutRegionRejectionInfo | null>(
    null,
  );

  const geoCountry = useGeoStore((s) => s.country);
  const geoStatus = useGeoStore((s) => s.status);

  const activeAudienceLocale = resolveAudienceLocale({
    rank: profile?.rank,

    country: profile?.country,

    preferredLocale: profile?.preferred_locale ?? preferredLocale,

    geoCountryHint: geoCountry,
  });

  const { t: tCommon } = useTranslation(activeAudienceLocale, 'common');
  const { t: tAccount } = useTranslation(activeAudienceLocale, 'account');
  const { t: tBilling } = useTranslation(activeAudienceLocale, 'billing');

  const isEnglishCopy = shouldUseEnglishCopy({
    rank: profile?.rank,

    country: profile?.country,

    preferredLocale: profile?.preferred_locale ?? preferredLocale,

    geoCountryHint: geoCountry,
  });

  const { planLabel, isPremiumMember, billingPayload, refetchBilling, primeBillingPayload } =
    useBillingAwareMembership(activeAudienceLocale);

  const showAppleBillingNotice = hasNonExpiredBillingProvider(billingPayload, 'apple');

  const isLegacyLemonMapped =
    billingPayload?.provider === 'lemon' && billingPayload?.migration_state?.is_mapped === true;

  const hasDoubleRenewalRisk = billingPayload?.migration_state?.double_renewal_risk === true;

  const showLemonBillingPortal =
    hasNonExpiredBillingProvider(billingPayload, 'lemon') && !isLegacyLemonMapped;

  const showStripeBillingPortal = hasNonExpiredBillingProvider(billingPayload, 'stripe');

  const showLemonBillingHistory = hasLemonBillingHistory(billingPayload);

  const [billingActionLoading, setBillingActionLoading] = useState<string | null>(null);

  const [planChangeTarget, setPlanChangeTarget] = useState<'monthly' | null>(null);

  const [showCancelConfirm, setShowCancelConfirm] = useState(false);

  const [showCoachingCancelConfirm, setShowCoachingCancelConfirm] = useState(false);

  const [invoicesExpanded, setInvoicesExpanded] = useState(false);

  const [invoices, setInvoices] = useState<LemonInvoiceItem[] | null>(null);

  const [invoicesLoading, setInvoicesLoading] = useState(false);

  const [invoicesError, setInvoicesError] = useState(false);

  const [billingRefreshing, setBillingRefreshing] = useState(false);

  const refreshBillingStatus = useCallback(async () => {
    await refetchBilling();
  }, [refetchBilling]);

  const handleRefreshBillingStatus = useCallback(async () => {
    setBillingRefreshing(true);

    try {
      await Promise.all([
        refetchBilling(),

        useAuthStore.getState().fetchProfile({ forceRefresh: true }),
      ]);
    } finally {
      setBillingRefreshing(false);
    }
  }, [refetchBilling]);

  const formatPeriodEnd = useCallback(
    (iso: string | null | undefined): string | null => {
      if (!iso) return null;

      const d = new Date(iso);

      if (!Number.isFinite(d.getTime())) return null;

      return d.toLocaleDateString(getIntlLocale(activeAudienceLocale));
    },
    [activeAudienceLocale],
  );

  const openBillingLink = useCallback(
    async (purpose: 'payment_method') => {
      setBillingActionLoading(purpose);

      try {
        const url =
          purpose === 'payment_method'
            ? await fetchPaymentMethodLinkForProvider(billingPayload?.provider)
            : await (async (): Promise<string | null> => {
                if (billingPayload?.provider === 'stripe') return fetchStripeBillingLink(purpose);
                if (billingPayload?.provider === 'lemon') return fetchLemonBillingLink(purpose);
                return null;
              })();

        if (url) {
          window.open(url, '_blank');
        } else {
          alert(tBilling('accountBilling.openBillingFailed'));
        }
      } finally {
        setBillingActionLoading(null);
      }
    },
    [billingPayload?.provider, isEnglishCopy],
  );

  const handleChangePlan = useCallback(async (target: 'monthly') => {
    setPlanChangeTarget(target);
  }, []);

  const confirmPlanChange = useCallback(async () => {
    if (!planChangeTarget) return;

    setBillingActionLoading(`change_${planChangeTarget}`);

    try {
      const result =
        billingPayload?.provider === 'stripe'
          ? await changeStripePlan(planChangeTarget)
          : billingPayload?.provider === 'lemon'
            ? await changeLemonPlan(planChangeTarget)
            : { ok: false, error: 'Unsupported billing provider' };

      if (result.ok) {
        pushToast(
          billingPayload?.provider === 'stripe'
            ? tBilling('accountBilling.planUpdated')
            : tBilling('accountBilling.planChangeScheduled'),

          'success',
        );

        setPlanChangeTarget(null);

        await refreshBillingStatus();
      } else {
        alert(
          result.error ?? (tBilling('accountBilling.planChangeFailed')),
        );
      }
    } finally {
      setBillingActionLoading(null);
    }
  }, [billingPayload?.provider, isEnglishCopy, planChangeTarget, pushToast, refreshBillingStatus]);

  const handleCancelPendingPlanChange = useCallback(async () => {
    setBillingActionLoading('cancel_pending');

    try {
      const result =
        billingPayload?.provider === 'stripe'
          ? await cancelPendingStripePlanChange()
          : billingPayload?.provider === 'lemon'
            ? await cancelPendingLemonPlanChange()
            : { ok: false, error: 'Unsupported billing provider' };

      if (result.ok) {
        pushToast(
          tBilling('accountBilling.planChangeCancelled'),
          'success',
        );

        await refreshBillingStatus();
      } else {
        alert(
          result.error ??
            (tBilling('accountBilling.planChangeCancelFailed')),
        );
      }
    } finally {
      setBillingActionLoading(null);
    }
  }, [billingPayload?.provider, isEnglishCopy, pushToast, refreshBillingStatus]);

  const handleResumeSubscription = useCallback(async () => {
    const msg = tBilling('accountBilling.resumeConfirm');

    if (!confirm(msg)) return;

    setBillingActionLoading('resume');

    try {
      const result =
        billingPayload?.provider === 'stripe' || billingPayload?.provider === 'lemon'
          ? await resumeSubscriptionForProvider(billingPayload.provider, 'premium')
          : { ok: false, error: 'Unsupported billing provider' };

      if (result.ok) {
        const optimistic = applyOptimisticBillingAfterResume(
          billingPayload,

          result.clearedScheduledCancel === true,
        );

        if (optimistic) {
          primeBillingPayload(optimistic);
        }

        pushToast(tBilling('accountBilling.resumed'), 'success');

        await refreshBillingStatus();
      } else {
        alert(
          result.error ??
            (tBilling('accountBilling.resumeFailed')),
        );
      }
    } finally {
      setBillingActionLoading(null);
    }
  }, [billingPayload, isEnglishCopy, primeBillingPayload, pushToast, refreshBillingStatus]);

  const handleConfirmCancelSubscription = useCallback(async () => {
    setBillingActionLoading('cancel');

    try {
      const result =
        billingPayload?.provider === 'stripe' || billingPayload?.provider === 'lemon'
          ? await cancelSubscriptionForProvider(billingPayload.provider, 'premium')
          : { ok: false, error: 'Unsupported billing provider' };

      if (result.ok) {
        pushToast(
          tBilling('accountBilling.cancelScheduled'),

          'success',
        );

        setShowCancelConfirm(false);

        await refreshBillingStatus();
      } else {
        pushToast(
          result.error ?? (tBilling('accountBilling.cancelFailed')),

          'error',
        );
      }
    } finally {
      setBillingActionLoading(null);
    }
  }, [billingPayload?.provider, isEnglishCopy, pushToast, refreshBillingStatus]);

  const handleResumeCoachingSubscription = useCallback(async () => {
    const msg = tBilling('accountBilling.resumeCoachingConfirm');

    if (!confirm(msg)) return;

    setBillingActionLoading('coaching_resume');

    try {
      const result = await resumeSubscriptionForProvider('stripe', 'coaching');

      if (result.ok) {
        pushToast(
          tBilling('accountBilling.coachingResumed'),
          'success',
        );

        await refreshBillingStatus();
      } else {
        alert(
          result.error ??
            (tBilling('accountBilling.coachingResumeFailed')),
        );
      }
    } finally {
      setBillingActionLoading(null);
    }
  }, [isEnglishCopy, pushToast, refreshBillingStatus]);

  const handleConfirmCancelCoachingSubscription = useCallback(async () => {
    setBillingActionLoading('coaching_cancel');

    try {
      const result = await cancelSubscriptionForProvider('stripe', 'coaching');

      if (result.ok) {
        pushToast(
          tBilling('accountBilling.coachingCancelScheduled'),
          'success',
        );

        setShowCoachingCancelConfirm(false);

        await refreshBillingStatus();
      } else {
        pushToast(
          result.error ??
            (tBilling('accountBilling.coachingCancelFailed')),
          'error',
        );
      }
    } finally {
      setBillingActionLoading(null);
    }
  }, [isEnglishCopy, pushToast, refreshBillingStatus]);

  const handleCoachingPaymentMethod = useCallback(async () => {
    setBillingActionLoading('coaching_payment');

    try {
      const url = await fetchPaymentMethodLinkForProvider('stripe');

      if (url) {
        window.open(url, '_blank');
      }
    } finally {
      setBillingActionLoading(null);
    }
  }, []);

  const handleSyncBillingRegion = useCallback(async () => {
    setBillingActionLoading('sync_billing_region');
    try {
      const result = await syncBillingRegion();
      if (!result.ok) {
        pushToast(
          (isEnglishCopy ? result.messageEn : result.messageJa) ??
            result.error ??
            (tBilling('accountBilling.regionUpdateFailed')),
          'error',
        );
        return;
      }
      setCheckoutRejection(null);
      await Promise.all([
        useAuthStore.getState().fetchProfile({ forceRefresh: true }),
        refetchBilling(),
      ]);
      pushToast(
        tBilling('accountBilling.regionUpdated', { country: result.country ?? '', currency: result.billingCurrency ?? '' }),
        'success',
      );
    } finally {
      setBillingActionLoading(null);
    }
  }, [isEnglishCopy, pushToast, refetchBilling]);

  const handleToggleInvoices = useCallback(async () => {
    if (invoicesExpanded) {
      setInvoicesExpanded(false);

      return;
    }

    setInvoicesExpanded(true);

    if (invoicesLoading) return;

    if (invoices !== null && !invoicesError) return;

    setInvoicesLoading(true);

    setInvoicesError(false);

    try {
      const fetched = await fetchLemonInvoices();

      if (fetched === null) {
        // invoices を null のままにして、次回展開時に再試行できるようにする

        setInvoicesError(true);
      } else {
        setInvoices(fetched);
      }
    } finally {
      setInvoicesLoading(false);
    }
  }, [invoices, invoicesError, invoicesExpanded, invoicesLoading]);

  const handleNicknameSave = useCallback(async () => {
    const trimmed = nicknameValue.trim();

    if (!trimmed || trimmed === profile?.nickname) {
      setNicknameEditing(false);

      return;
    }

    setNicknameSaving(true);

    const result = await updateNickname(trimmed);

    setNicknameSaving(false);

    if (result.success) {
      pushToast(tAccount('profile.nicknameUpdated'), 'success');

      setNicknameEditing(false);
    } else {
      pushToast(result.message, 'error');
    }
  }, [nicknameValue, profile?.nickname, updateNickname, pushToast, isEnglishCopy]);

  const periodEndLabel = formatPeriodEnd(billingPayload?.current_period_ends_at);

  const pendingEffectiveLabel = formatPeriodEnd(
    billingPayload?.pending_plan_effective_at ?? billingPayload?.current_period_ends_at,
  );

  const isCancelScheduled = billingPayload?.pending_cancel_effective_at != null;

  const isCancelledGrace = billingPayload?.entitlement_state === 'cancelled_but_active_until_end';

  const cancelEffectiveLabel = formatPeriodEnd(
    billingPayload?.pending_cancel_effective_at ?? billingPayload?.current_period_ends_at,
  );

  const canChangePlan = billingPayload?.can_change_plan === true;

  const canCancelPendingPlanChange = billingPayload?.can_cancel_pending_plan_change === true;

  const canResume = billingPayload?.can_resume === true;

  const canManagePayment = billingPayload?.can_manage_payment === true;

  const canCancelSubscription =
    billingPayload?.entitlement_state === 'active' && !isCancelScheduled;

  const pendingPlanCode = billingPayload?.pending_plan_code ?? null;

  const pendingIntervalLabel = pendingPlanCode
    ? getPlanIntervalLabel(pendingPlanCode, activeAudienceLocale)
    : null;

  const billingCurrency = resolveDisplayBillingCurrency({
    profileBillingCurrency: profile?.billing_currency ?? billingPayload?.billing_currency ?? null,

    isEnglishCopy,
  });

  const nextBillingAmount = nextBillingAmountFromPayload(billingPayload);

  const nextBillingLabel =
    nextBillingAmount != null
      ? formatBillingAmountValue(
          nextBillingAmount,
          pendingPlanCode ?? billingPayload?.plan_code ?? 'unknown',
          activeAudienceLocale,
          billingCurrency,
        )
      : null;

  const hasBundledCoaching =
    billingPayload?.coaching_subscription?.is_bundled_with_premium === true;

  const coachingEntitlementState = billingPayload?.coaching_subscription?.entitlement_state;

  const isCoachingEntitlementActive =
    coachingEntitlementState === 'active' ||
    coachingEntitlementState === 'payment_issue_with_access' ||
    coachingEntitlementState === 'cancelled_but_active_until_end';

  const showTimezone = canAccessCoaching({
    isAdmin: profile?.isAdmin,
    rank: profile?.rank,
    coachingEntitlementState,
  });

  const displayPlanLabel =
    hasBundledCoaching && isCoachingEntitlementActive && billingPayload?.plan_code !== 'core_yearly'
      ? tBilling('accountBilling.bundleMonthlyLabel')
      : planLabel;

  const showChangeToMonthly = canChangePlan && billingPayload?.plan_code === 'core_yearly';

  const coachingCheckoutEnabled = import.meta.env.VITE_ENABLE_STRIPE_COACHING_CHECKOUT === 'true';

  const salesPlan = resolveSalesPlan({
    country: profile?.country,
    geoCountry,
    billing_currency: profile?.billing_currency,
  });

  const normalizedGeoCountry = normalizeIsoCountryCode(geoCountry);
  const normalizedProfileCountry = normalizeIsoCountryCode(profile?.country);
  const effectiveBillingCountry = resolveEffectiveBillingCountry(geoCountry, profile?.country);
  const expectedSyncCurrency = normalizedGeoCountry === 'JP' ? 'JPY' : 'USD';
  const hasActiveCoachingSubscription = billingPayload?.coaching_subscription != null;
  const isTaxUnsupportedRegion =
    !isIOSWebView() &&
    !showAppleBillingNotice &&
    isWebCheckoutBlockedByTaxRegion(geoCountry, profile?.country);
  const canSyncBillingRegion =
    !isIOSWebView() &&
    !showAppleBillingNotice &&
    !isPremiumMember &&
    !hasActiveCoachingSubscription &&
    geoStatus === 'success' &&
    normalizedGeoCountry !== null &&
    hasBillingRegionMismatch({
      country: profile?.country ?? null,
      billing_currency: profile?.billing_currency ?? null,
      geoCountry,
    });

  const showCoachingSection = Boolean(
    billingPayload &&
      (billingPayload.coaching_subscription ||
        (coachingCheckoutEnabled &&
          billingCurrency !== 'USD' &&
          !isIOSWebView() &&
          !showAppleBillingNotice &&
          isPremiumMember)),
  );

  /** フリー・期限切れでは次回更新日・請求額を出さない（DBに period 残存していても） */

  const showBillingSchedule =
    isPremiumMember && !pendingPlanCode && !isCancelScheduled && !isCancelledGrace;

  /** deleteAccount と同様: profiles.rank が free かつ課金上もフリー相当のときのみ退会可 */

  const canWithdrawAccount =
    (profile?.rank ?? 'free') === 'free' && !isPremiumMember && !hasActiveCoachingSubscription;

  // アカウント画面を開いたとき・Checkout 戻り時に最新状態を取得（即時反映）

  useEffect(() => {
    if (!open || !profile?.id) return;

    let cancelled = false;

    const initialRank = profile.rank;

    const extractSessionId = (): string | null => {
      const hashQueryIndex = window.location.hash.indexOf('?');
      const hashQuery = hashQueryIndex >= 0 ? window.location.hash.slice(hashQueryIndex + 1) : '';
      const fromHash = new URLSearchParams(hashQuery).get('session_id');
      if (fromHash) return fromHash;
      return new URLSearchParams(window.location.search).get('session_id');
    };

    const checkoutSessionId = extractSessionId();
    const hasCheckoutSession = checkoutSessionId !== null;

    const refreshOnce = async () => {
      await Promise.all([
        useAuthStore.getState().fetchProfile({ forceRefresh: true }),

        refetchBilling(),
      ]);
    };

    const refreshWithPolling = async () => {
      const maxTries = 7; // 約10秒（1.5s * 6回 + 初回）
      let browserConversionFired = false;
      const userId = profile.id;
      const accessToken = useAuthStore.getState().session?.access_token ?? null;

      for (let i = 0; i < maxTries && !cancelled; i++) {
        const [, , rejection] = await Promise.all([
          useAuthStore.getState().fetchProfile({ forceRefresh: true }),

          refetchBilling(),

          checkoutSessionId ? fetchCheckoutRejectionForSession(checkoutSessionId) : Promise.resolve(null),
        ]);

        if (cancelled) break;

        if (rejection) {
          setCheckoutRejection(rejection);
          break;
        }

        const currentRank = useAuthStore.getState().profile?.rank;

        // 利用権が付いたことを確認してから、購入前に開いていたフレーズへ戻す。
        const returnPath =
          currentRank !== undefined && currentRank !== 'free' ? takeCheckoutReturn() : null;

        if (currentRank && currentRank !== initialRank) {
          setCheckoutRejection(null);
          if (!browserConversionFired) {
            browserConversionFired = true;
            // Browser can confirm trial status; the paid conversion must come
            // from the invoice webhook with the actual amount/currency.
            const billingSnapshot = await refreshBillingStatusPayload(accessToken);
            if (!cancelled && billingSnapshot?.status === 'trial') {
              trackMetaStartTrial(userId);
            }
          }
          if (returnPath) window.location.assign(returnPath);
          break;
        }

        if (returnPath) {
          window.location.assign(returnPath);
          break;
        }

        if (i < maxTries - 1) {
          await new Promise((r) => setTimeout(r, 1500));
        }
      }
    };

    if (hasCheckoutSession) {
      void refreshWithPolling();
    } else {
      void refreshOnce();
    }

    return () => {
      cancelled = true;
    };
  }, [open, profile?.id, refetchBilling]);

  useEffect(() => {
    setPreferredLocale(profile?.preferred_locale ?? resolveAudienceLocale());
  }, [profile?.preferred_locale]);

  useEffect(() => {
    setTimezoneValue(profile?.timezone ?? resolveUserTimezone(profile));
  }, [profile?.timezone, profile?.country]);

  // メールアドレス変更ステータスを監視してToast表示

  useEffect(() => {
    if (emailChangeStatus && emailChangeStatus.type) {
      pushToast(
        emailChangeStatus.message,

        emailChangeStatus.type,

        {
          duration: emailChangeStatus.type === 'success' ? 5000 : 7000,

          title: emailChangeStatus.title,
        },
      );

      clearEmailChangeStatus();
    }
  }, [emailChangeStatus, pushToast, clearEmailChangeStatus]);

  if (!open) return null;

  return (
    <div className="w-full h-full flex flex-col bg-gradient-game text-white">
      {/* Global header */}

      <GameHeader />

      {/* Page body */}

      <div className="flex-1 w-full flex flex-col items-center overflow-auto p-6">
        <div className="w-full max-w-md space-y-6 [&_button]:font-accent [&_button]:font-bold">
          <h2 className="text-xl font-extrabold tracking-tight text-center user-name">
            {tAccount('account.title')}
          </h2>

          {profile ? (
            <div className="space-y-4">
              {/* ニックネーム */}

              <div className="bg-slate-800/80 rounded-xl p-4 border border-slate-700/50">
                <label className="text-xs text-gray-400">
                  {tAccount('profile.nickname')}
                </label>

                {nicknameEditing ? (
                  <div className="flex gap-2 mt-1">
                    <input
                      type="text"

                      className="flex-1 p-2 rounded-lg bg-slate-700 text-sm focus:outline-none focus:ring-1 focus:ring-primary-400"

                      value={nicknameValue}

                      onChange={(e) => setNicknameValue(e.target.value)}

                      maxLength={20}

                      disabled={nicknameSaving}

                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleNicknameSave();
                      }}
                    />

                    <button
                      className="px-3 py-2 rounded-lg bg-primary-600 hover:bg-primary-500 text-xs text-white transition-colors disabled:opacity-50 whitespace-nowrap"

                      disabled={
                        nicknameSaving ||
                        !nicknameValue.trim() ||
                        nicknameValue.trim() === profile?.nickname
                      }

                      onClick={() => void handleNicknameSave()}
                    >
                      {nicknameSaving ? '...' : tCommon('common.save')}
                    </button>

                    <button
                      className="px-3 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs text-gray-200 transition-colors whitespace-nowrap"

                      onClick={() => setNicknameEditing(false)}

                      disabled={nicknameSaving}
                    >
                      {tCommon('common.cancel')}
                    </button>
                  </div>
                ) : (
                  <div className="flex justify-between items-center mt-1">
                    <span className="font-extrabold text-sm user-name">{profile?.nickname}</span>

                    <button
                      className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs text-gray-200 transition-colors"

                      onClick={() => {
                        setNicknameValue(profile?.nickname ?? '');
                        setNicknameEditing(true);
                      }}
                    >
                      {tAccount('account.edit')}
                    </button>
                  </div>
                )}
              </div>

              {/* 言語設定 */}

              <div className="bg-slate-800/80 rounded-xl p-4 border border-slate-700/50 space-y-3">
                <div className="space-y-2">
                  <label htmlFor="preferredLocale" className="text-xs text-gray-400">
                    {tCommon('account.languageLabel')}
                  </label>

                  <div className="flex gap-2">
                    <select
                      id="preferredLocale"

                      className="flex-1 p-2 rounded-lg bg-slate-700 text-sm focus:outline-none focus:ring-1 focus:ring-primary-400"

                      value={preferredLocale}

                      onChange={(e) => {
                        const next = normalizeAppLocale(e.target.value);
                        if (next) setPreferredLocale(next);
                      }}

                      disabled={localeSaving}
                    >
                      {PUBLISHED_LOCALES.map((loc) => (
                        <option key={loc} value={loc}>
                          {LOCALE_CONFIGS[loc].nativeName}
                        </option>
                      ))}
                    </select>

                    <button
                      className="px-3 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs text-gray-200 transition-colors disabled:opacity-50 whitespace-nowrap"

                      disabled={
                        localeSaving ||
                        preferredLocale === (profile.preferred_locale ?? resolveAudienceLocale())
                      }

                      onClick={async () => {
                        setLocaleSaving(true);

                        try {
                          await getSupabaseClient()
                            .from('profiles')

                            .update({ preferred_locale: preferredLocale })

                            .eq('id', profile.id);

                          persistPreferredLocale(preferredLocale);

                          useAuthStore.setState((state) => {
                            if (state.profile) {
                              state.profile = {
                                ...state.profile,

                                preferred_locale: preferredLocale,
                              };
                            }
                          });

                          await Promise.all([
                            useAuthStore.getState().fetchProfile({ forceRefresh: true }),
                            refetchBilling(),
                          ]);

                          pushToast(tCommon('account.languageUpdated'), 'success');
                        } catch (err) {
                          pushToast(
                            tCommon('account.languageUpdateFailed', {
                              message: err instanceof Error ? err.message : String(err),
                            }),

                            'error',
                          );
                        } finally {
                          setLocaleSaving(false);
                        }
                      }}
                    >
                      {localeSaving ? '...' : tCommon('account.languageSave')}
                    </button>
                  </div>
                </div>

                {showTimezone ? (
                <div className="space-y-2 pt-3 border-t border-slate-700/50">
                  <label htmlFor="profileTimezone" className="text-xs text-gray-400">
                    {tAccount('account.timezone')}
                  </label>

                  <div className="flex gap-2">
                    <select
                      id="profileTimezone"

                      className="flex-1 p-2 rounded-lg bg-slate-700 text-sm focus:outline-none focus:ring-1 focus:ring-primary-400"

                      value={timezoneValue}

                      onChange={(event) => setTimezoneValue(event.target.value)}

                      disabled={timezoneSaving}
                    >
                      {TIMEZONE_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.labels[activeAudienceLocale]}
                        </option>
                      ))}

                      {!TIMEZONE_OPTIONS.some(
                        (option) => option.value === detectBrowserTimezone(),
                      ) && (
                        <option value={detectBrowserTimezone()}>
                          {tAccount('account.browserDefault')} (
                          {detectBrowserTimezone()})
                        </option>
                      )}
                    </select>

                    <button
                      className="px-3 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs text-gray-200 transition-colors disabled:opacity-50 whitespace-nowrap"

                      disabled={
                        timezoneSaving ||
                        timezoneValue === (profile.timezone ?? resolveUserTimezone(profile))
                      }

                      onClick={async () => {
                        setTimezoneSaving(true);

                        try {
                          await getSupabaseClient()
                            .from('profiles')

                            .update({ timezone: timezoneValue })

                            .eq('id', profile.id);

                          useAuthStore.setState((state) => {
                            if (state.profile) {
                              state.profile = {
                                ...state.profile,

                                timezone: timezoneValue,
                              };
                            }
                          });

                          pushToast(
                            tAccount('account.timezoneUpdated'),

                            'success',
                          );
                        } catch (err) {
                          pushToast(
                            tAccount('account.timezoneUpdateFailed', { message: (err instanceof Error ? err.message : String(err)) }),

                            'error',
                          );
                        } finally {
                          setTimezoneSaving(false);
                        }
                      }}
                    >
                      {timezoneSaving ? '...' : tCommon('common.save')}
                    </button>
                  </div>
                </div>
                ) : null}

                {/* メールアドレス */}

                <div className="flex justify-between items-center text-sm pt-3 border-t border-slate-700/50">
                  <span className="text-gray-400">
                    {tAccount('account.email')}
                  </span>

                  <span className="font-medium text-xs truncate ml-4 max-w-[200px]">
                    {profile.email}
                  </span>
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-700/50">
                  <label htmlFor="newEmail" className="text-xs text-gray-400">
                    {tAccount('account.changeEmail')}
                  </label>

                  <div className="flex gap-2">
                    <input
                      id="newEmail"

                      type="email"

                      className="flex-1 p-2 rounded-lg bg-slate-700 text-sm focus:outline-none focus:ring-1 focus:ring-primary-400"

                      value={newEmail}

                      onChange={(e) => setNewEmail(e.target.value)}

                      placeholder={tAccount('account.newEmailPlaceholder')}

                      disabled={emailUpdating || emailChangePendingAddress != null}
                    />

                    <button
                      type="button"

                      className="px-3 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs text-gray-200 transition-colors disabled:opacity-50 whitespace-nowrap"

                      disabled={
                        emailUpdating ||
                        emailChangePendingAddress != null ||
                        !newEmail.trim() ||
                        newEmail.trim() === profile?.email
                      }

                      onClick={async () => {
                        const email = newEmail.trim();

                        if (!email) {
                          setEmailMessage(
                            tAccount('account.enterEmail'),
                          );

                          return;
                        }

                        if (email === profile?.email) {
                          setEmailMessage(
                            tAccount('account.sameEmail'),
                          );

                          return;
                        }

                        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

                        if (!emailRegex.test(email)) {
                          setEmailMessage(
                            tAccount('account.invalidEmail'),
                          );

                          return;
                        }

                        setEmailUpdating(true);

                        setEmailMessage('');

                        try {
                          const result = await updateEmail(email, isEnglishCopy);

                          setEmailMessage(result.message);

                          if (result.success) {
                            setEmailChangePendingAddress(email);

                            setEmailOtpCode('');
                          }
                        } catch (err) {
                          setEmailMessage(
                            tAccount('account.sendCodeFailed', { message: (err instanceof Error ? err.message : String(err)) }),
                          );
                        } finally {
                          setEmailUpdating(false);
                        }
                      }}
                    >
                      {emailUpdating ? '...' : tAccount('account.sendCode')}
                    </button>
                  </div>

                  {emailChangePendingAddress != null && (
                    <div className="space-y-2 mt-3 p-3 rounded-lg bg-slate-900/50 border border-slate-600/50">
                      <p className="text-xs text-gray-400">
                        {tAccount('account.sentTo')}:{' '}
                        <span className="text-gray-200 font-medium">
                          {emailChangePendingAddress}
                        </span>
                      </p>

                      <label htmlFor="emailOtp" className="text-xs text-gray-400">
                        {tAccount('account.sixDigitCode')}
                      </label>

                      <div className="flex gap-2 flex-wrap">
                        <input
                          id="emailOtp"

                          type="text"

                          inputMode="numeric"

                          autoComplete="one-time-code"

                          maxLength={6}

                          className="flex-1 min-w-[8rem] p-2 rounded-lg bg-slate-700 text-sm tracking-widest focus:outline-none focus:ring-1 focus:ring-primary-400"

                          value={emailOtpCode}

                          onChange={(e) =>
                            setEmailOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                          }

                          placeholder={isEnglishCopy ? '000000' : '000000'}

                          disabled={emailOtpVerifying}
                        />

                        <button
                          type="button"

                          className="px-3 py-2 rounded-lg bg-primary-600 hover:bg-primary-500 text-xs text-white transition-colors disabled:opacity-50 whitespace-nowrap"

                          disabled={emailOtpVerifying || emailOtpCode.replace(/\s/g, '').length < 6}

                          onClick={async () => {
                            const pending = emailChangePendingAddress;

                            if (!pending) return;

                            setEmailOtpVerifying(true);

                            setEmailMessage('');

                            try {
                              const result = await verifyEmailChangeOtp(
                                pending,

                                emailOtpCode,

                                isEnglishCopy,
                              );

                              setEmailMessage(result.message);

                              if (result.success) {
                                pushToast(
                                  tAccount('account.emailUpdated'),

                                  'success',
                                );

                                setEmailChangePendingAddress(null);

                                setNewEmail('');

                                setEmailOtpCode('');
                              }
                            } catch (err) {
                              setEmailMessage(
                                tAccount('account.verificationFailed', { message: (err instanceof Error ? err.message : String(err)) }),
                              );
                            } finally {
                              setEmailOtpVerifying(false);
                            }
                          }}
                        >
                          {emailOtpVerifying ? '...' : tAccount('account.verify')}
                        </button>
                      </div>

                      <div className="flex gap-2 flex-wrap">
                        <button
                          type="button"

                          className="text-xs text-primary-300 hover:underline disabled:opacity-50"

                          disabled={emailUpdating || emailOtpVerifying}

                          onClick={async () => {
                            const pending = emailChangePendingAddress;

                            if (!pending) return;

                            setEmailUpdating(true);

                            setEmailMessage('');

                            try {
                              const result = await updateEmail(pending, isEnglishCopy);

                              setEmailMessage(result.message);
                            } finally {
                              setEmailUpdating(false);
                            }
                          }}
                        >
                          {tAccount('account.resendCode')}
                        </button>

                        <button
                          type="button"

                          className="text-xs text-gray-400 hover:underline"

                          disabled={emailOtpVerifying}

                          onClick={() => {
                            setEmailChangePendingAddress(null);

                            setEmailOtpCode('');

                            setEmailMessage('');
                          }}
                        >
                          {tCommon('common.cancel')}
                        </button>
                      </div>
                    </div>
                  )}

                  {emailMessage && (
                    <div
                      className={`text-xs p-2 rounded-lg ${
                        emailMessage.includes('送信しました') ||
                        emailMessage.includes('verification code') ||
                        emailMessage.includes('更新しました') ||
                        emailMessage.includes('updated')
                          ? 'text-green-400 bg-green-900/20'
                          : 'text-red-400 bg-red-900/20'
                      }`}
                    >
                      {emailMessage}
                    </div>
                  )}
                </div>
              </div>

              {/* あなたのプラン */}

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-lg font-semibold">
                    {tBilling('accountBilling.yourPlan')}
                  </h3>

                  <button
                    type="button"

                    className="btn btn-xs btn-ghost gap-1.5 text-gray-400 hover:text-gray-200 shrink-0"

                    disabled={billingRefreshing || billingActionLoading !== null}

                    onClick={() => void handleRefreshBillingStatus()}

                    aria-label={tBilling('accountBilling.refreshPlanStatus')}
                  >
                    <FaSyncAlt
                      className={`w-3 h-3 ${billingRefreshing ? 'animate-spin' : ''}`}

                      aria-hidden
                    />

                    <span>
                      {billingRefreshing
                        ? tBilling('accountBilling.updating')
                        : tBilling('accountBilling.refresh')}
                    </span>
                  </button>
                </div>

                <div className="bg-slate-800 p-4 rounded-lg space-y-2">
                  <div className="flex justify-between items-center">
                    <span>{tBilling('accountBilling.currentPlan')}</span>

                    <span className="font-semibold text-primary-400">{displayPlanLabel}</span>
                  </div>

                  {periodEndLabel && showBillingSchedule && !isCancelledGrace && (
                    <p className="text-xs text-gray-400">
                      {tBilling('accountBilling.nextRenewal', { date: periodEndLabel })}
                    </p>
                  )}

                  {showBillingSchedule && !isCancelledGrace && nextBillingLabel && (
                    <p className="text-xs text-gray-400">
                      {tBilling('accountBilling.nextCharge', { amount: nextBillingLabel })}
                    </p>
                  )}

                  {pendingPlanCode && pendingEffectiveLabel && pendingIntervalLabel && (
                    <p className="text-xs text-blue-200">
                      {tBilling('accountBilling.switchingOn', { interval: pendingIntervalLabel, date: pendingEffectiveLabel })}
                    </p>
                  )}

                  {pendingPlanCode && nextBillingLabel && (
                    <p className="text-xs text-gray-400">
                      {tBilling('accountBilling.nextCharge', { amount: nextBillingLabel })}
                    </p>
                  )}

                  {pendingPlanCode && (
                    <p className="text-xs text-gray-400">
                      {tBilling('accountBilling.noAdditionalChargeToday')}
                    </p>
                  )}

                  {cancelEffectiveLabel && (isCancelledGrace || isCancelScheduled) && (
                    <p className="text-xs text-amber-300">
                      {tBilling('accountBilling.accessUntil', { date: cancelEffectiveLabel })}
                    </p>
                  )}

                  {checkoutRejection && (
                    <div
                      role="alert"
                      className="rounded-lg border border-rose-500/45 bg-rose-950/35 p-3 text-xs text-rose-100 space-y-1.5 mt-2"
                    >
                      <p className="font-semibold text-rose-200">
                        {checkoutRejection.code === 'unsupported_region_tax'
                          ? tBilling('accountBilling.canceledUnsupportedRegionTitle')
                          : tBilling('accountBilling.canceledRegionMismatchTitle')}
                      </p>
                      <p className="leading-relaxed">
                        {checkoutRejection.code === 'unsupported_region_tax'
                          ? tBilling('regionBlock.unsupported_region_tax')
                          : tBilling('accountBilling.canceledRegionMismatchBody')}
                        {checkoutRejection.refunded
                          ? tBilling('accountBilling.fullRefundIssued')
                          : ''}
                      </p>
                    </div>
                  )}

                  {!isPremiumMember && !showAppleBillingNotice && isTaxUnsupportedRegion && (
                    <div
                      role="alert"
                      className="rounded-lg border border-amber-500/45 bg-amber-950/35 p-3 text-xs text-amber-100 space-y-1 mt-2"
                    >
                      <p className="font-semibold text-amber-200">
                        {tBilling('pricing.webCheckoutUnavailableTitle', { region: effectiveBillingCountry ?? tBilling('pricing.unsupportedRegionFallback') })}
                      </p>
                      <p className="leading-relaxed">
                        {tBilling('regionBlock.unsupported_region_tax')}
                      </p>
                    </div>
                  )}

                  {!isPremiumMember && !showAppleBillingNotice && (
                    <button
                      type="button"

                      className="w-full py-2.5 rounded-lg font-semibold text-sm bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-black transition-all duration-200 mt-2 disabled:opacity-50"

                      disabled={isTaxUnsupportedRegion}

                      onClick={() =>
                        navigateToInAppPricing({
                          plan: salesPlan === 'lesson' ? 'bundle_monthly' : undefined,
                          source: 'account_modal',
                          returnTo: '/main/account',
                        })
                      }
                    >
                      {tBilling(salesPlan === 'lesson' ? 'accountBilling.subscribeCoaching' : 'accountBilling.subscribePremium')}
                    </button>
                  )}

                  {showAppleBillingNotice && (
                    <div className="bg-orange-900/20 rounded-lg p-3 border border-orange-700/30 mt-2">
                      <p className="text-sm text-orange-200 font-semibold mb-1">
                        {tBilling('pricing.iosSubscribedTitle')}
                      </p>

                      <p className="text-xs text-gray-300 leading-relaxed">
                        {tBilling(billingCurrency === 'USD' ? 'pricing.iosManageNote' : 'pricing.iosSubscribedBody')}
                      </p>
                    </div>
                  )}

                  {(showLemonBillingPortal || showStripeBillingPortal || hasDoubleRenewalRisk) && (
                    <div className="bg-blue-900/20 rounded-lg p-3 border border-blue-700/30 mt-2 space-y-2">
                      {hasDoubleRenewalRisk && (
                        <div
                          role="alert"
                          className="rounded border border-amber-500/50 bg-amber-950/40 px-2.5 py-2 text-xs text-amber-100"
                        >
                          {tBilling('accountBilling.dualScheduleWarning')}
                        </div>
                      )}
                      <p className="text-sm text-blue-200 font-semibold mb-1">
                        {billingPayload?.provider === 'stripe'
                          ? tBilling('accountBilling.webBillingStripe')
                          : tBilling('accountBilling.webBillingLemon')}
                      </p>

                      {showChangeToMonthly && (
                        <button
                          type="button"

                          className="btn btn-sm btn-outline w-full"

                          disabled={billingActionLoading !== null}

                          onClick={() => void handleChangePlan('monthly')}
                        >
                          {billingActionLoading === 'change_monthly'
                            ? tCommon('common.processing')
                            : tBilling('accountBilling.switchToMonthly')}
                        </button>
                      )}

                      {canCancelPendingPlanChange && pendingIntervalLabel && (
                        <button
                          type="button"

                          className="btn btn-sm btn-outline w-full"

                          disabled={billingActionLoading !== null}

                          onClick={() => void handleCancelPendingPlanChange()}
                        >
                          {billingActionLoading === 'cancel_pending'
                            ? tCommon('common.processing')
                            : tBilling('accountBilling.cancelSwitchTo', { interval: pendingIntervalLabel })}
                        </button>
                      )}

                      {canResume && (
                        <button
                          type="button"

                          className="btn btn-sm btn-primary w-full"

                          disabled={billingActionLoading !== null}

                          onClick={() => void handleResumeSubscription()}
                        >
                          {billingActionLoading === 'resume'
                            ? tCommon('common.processing')
                            : tBilling('accountBilling.resumeSubscription')}
                        </button>
                      )}

                      {canCancelSubscription && (
                        <button
                          type="button"

                          className="btn btn-sm btn-outline w-full text-red-300 border-red-700/50"

                          disabled={billingActionLoading !== null}

                          onClick={() => setShowCancelConfirm(true)}
                        >
                          {billingActionLoading === 'cancel'
                            ? tCommon('common.processing')
                            : tBilling('accountBilling.cancelSubscription')}
                        </button>
                      )}

                      {canManagePayment && (
                        <button
                          type="button"

                          className="btn btn-sm btn-outline w-full"

                          disabled={billingActionLoading !== null}

                          onClick={() => void openBillingLink('payment_method')}
                        >
                          {billingActionLoading === 'payment_method'
                            ? tBilling('paymentIssue.opening')
                            : tBilling('paymentIssue.updateMethod')}
                        </button>
                      )}
                    </div>
                  )}

                  {!isIOSWebView() && !showAppleBillingNotice && (
                    <div className="pt-2 border-t border-slate-700/60 mt-2 space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-gray-400">
                        <span>
                          {tBilling('accountBilling.billingRegionLabel')}
                        </span>
                        <span className="text-gray-200 font-medium">
                          {normalizedProfileCountry ?? (tBilling('accountBilling.unset'))} /{' '}
                          {billingCurrency}
                        </span>
                      </div>

                      {canSyncBillingRegion && (
                        <button
                          type="button"
                          className="btn btn-sm btn-outline w-full mt-1"
                          disabled={billingActionLoading !== null}
                          onClick={() => void handleSyncBillingRegion()}
                        >
                          {billingActionLoading === 'sync_billing_region'
                            ? tBilling('accountBilling.updating')
                            : tBilling('pricing.syncRegionButton', { country: normalizedGeoCountry ?? '', currency: expectedSyncCurrency ?? '' })}
                        </button>
                      )}
                    </div>
                  )}

                  {showCoachingSection && billingPayload && (
                      <div className="bg-emerald-900/20 rounded-lg p-3 border border-emerald-700/30 mt-2 space-y-2">
                        <p className="text-sm text-emerald-200 font-semibold mb-1">
                          {tBilling('accountBilling.coachingSectionTitle')}
                        </p>

                        {billingPayload.coaching_subscription ? (
                          <>
                            {(() => {
                              const coachingSub = billingPayload.coaching_subscription;
                              const pendingCancel =
                                coachingSub.pending_cancel_effective_at != null ||
                                coachingSub.entitlement_state === 'cancelled_but_active_until_end';

                              if (coachingSub.entitlement_state === 'payment_issue_no_access') {
                                return (
                                  <p className="text-xs text-red-300">
                                    {tBilling('accountBilling.coachingPaymentFailed')}
                                  </p>
                                );
                              }

                              if (coachingSub.entitlement_state === 'payment_issue_with_access') {
                                return (
                                  <p className="text-xs text-amber-300">
                                    {tBilling('accountBilling.coachingPaymentIssue')}
                                  </p>
                                );
                              }

                              if (pendingCancel) {
                                return (
                                  <p className="text-xs text-gray-400">
                                    {tBilling('accountBilling.coachingCancelNotice')}
                                  </p>
                                );
                              }

                                return (
                                  <p className="text-xs text-gray-400">
                                    {coachingSub.provider === 'apple'
                                      ? tBilling('accountBilling.coachingManagedIos')
                                      : coachingSub.is_bundled_with_premium
                                        ? tBilling('accountBilling.coachingBilledTogether', { amount: nextBillingLabel ? (activeAudienceLocale === 'ja' ? `（${nextBillingLabel}）` : ` (${nextBillingLabel})`) : '' })
                                        : tBilling('accountBilling.coachingAlongsidePremium')}
                                  </p>
                                );
                            })()}

                            {(() => {
                              const coachingSub = billingPayload.coaching_subscription;
                              const coachingPendingCancel =
                                coachingSub.pending_cancel_effective_at != null ||
                                coachingSub.entitlement_state === 'cancelled_but_active_until_end';
                              const hideCoachingSchedule =
                                coachingSub.entitlement_state === 'payment_issue_no_access';
                              if (hideCoachingSchedule) return null;

                              const periodEnd = coachingPendingCancel
                                ? (coachingSub.pending_cancel_effective_at ??
                                  coachingSub.current_period_ends_at)
                                : coachingSub.current_period_ends_at;
                              const periodEndLabel = formatPeriodEnd(periodEnd);
                              const coachingCurrency = coachingSub.billing_currency;
                              const coachingNextAmount =
                                coachingCurrency === 'USD'
                                  ? coachingSub.next_billing_amount_usd
                                  : coachingSub.next_billing_amount_jpy;
                              const showCoachingNextAmount =
                                !coachingSub.is_bundled_with_premium &&
                                !coachingPendingCancel &&
                                coachingSub.provider !== 'apple' &&
                                coachingNextAmount != null;

                              if (!periodEndLabel && !showCoachingNextAmount) return null;

                              return (
                                <>
                                  {periodEndLabel && (
                                    <p className="text-xs text-gray-400">
                                      {coachingPendingCancel
                                        ? tBilling('accountBilling.coachingEnds', { date: periodEndLabel })
                                        : tBilling('accountBilling.nextRenewal', { date: periodEndLabel })}
                                    </p>
                                  )}
                                  {showCoachingNextAmount && coachingNextAmount != null && (
                                    <p className="text-xs text-gray-400">
                                      {tBilling('accountBilling.nextCharge', { amount: formatBillingAmountValue(coachingNextAmount, 'core_monthly', activeAudienceLocale, coachingCurrency) })}
                                    </p>
                                  )}
                                </>
                              );
                            })()}

                            {billingPayload.coaching_subscription.can_resume &&
                              billingPayload.coaching_subscription.provider === 'stripe' && (
                              <button
                                type="button"
                                className="btn btn-sm btn-primary w-full"
                                disabled={billingActionLoading !== null}
                                onClick={() => void handleResumeCoachingSubscription()}
                              >
                                {billingActionLoading === 'coaching_resume'
                                  ? tCommon('common.processing')
                                  : tBilling('accountBilling.resumeCoaching')}
                              </button>
                            )}

                            {billingPayload.coaching_subscription.can_cancel &&
                              billingPayload.coaching_subscription.provider === 'stripe' && (
                              <button
                                type="button"
                                className="btn btn-sm btn-outline w-full text-red-300 border-red-700/50"
                                disabled={billingActionLoading !== null}
                                onClick={() => setShowCoachingCancelConfirm(true)}
                              >
                                {billingActionLoading === 'coaching_cancel'
                                  ? tCommon('common.processing')
                                  : tBilling('accountBilling.cancelCoaching')}
                              </button>
                            )}

                            {billingPayload.coaching_subscription.can_manage_payment &&
                              billingPayload.coaching_subscription.provider === 'stripe' &&
                              !isIOSWebView() &&
                              !showStripeBillingPortal && (
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline w-full"
                                  disabled={billingActionLoading !== null}
                                  onClick={() => void handleCoachingPaymentMethod()}
                                >
                                  {billingActionLoading === 'coaching_payment'
                                    ? tBilling('paymentIssue.opening')
                                    : tBilling('accountBilling.updateCoachingPayment')}
                                </button>
                              )}
                          </>
                        ) : (
                          <>
                            <p className="text-xs text-gray-300 leading-relaxed">
                              {tBilling('accountBilling.upgradeProratedJpy')}
                            </p>

                            {!isIOSWebView() ? (
                              <button
                                type="button"
                                className="btn btn-sm btn-outline w-full"
                                onClick={() => {
                                  window.location.hash = '#coaching-info';
                                }}
                              >
                                {tBilling('accountBilling.upgradeCta')}
                              </button>
                            ) : (
                              <p className="text-xs text-amber-300">
                                {tBilling('accountBilling.manageViaIosShort')}
                              </p>
                            )}
                          </>
                        )}
                      </div>
                    )}

                  {showLemonBillingHistory && (
                    <div className="bg-blue-900/20 rounded-lg p-3 border border-blue-700/30 mt-2 space-y-2">
                      <p className="text-sm text-blue-200 font-semibold mb-1">
                        {tBilling('accountBilling.invoiceHistoryTitle')}
                      </p>

                      <button
                        type="button"

                        className="btn btn-sm btn-outline w-full"

                        disabled={billingActionLoading !== null || invoicesLoading}

                        onClick={() => void handleToggleInvoices()}
                      >
                        {invoicesLoading
                          ? tCommon('common.loading')
                          : invoicesExpanded ? tBilling('accountBilling.hideInvoices') : tBilling('accountBilling.viewInvoices')}
                      </button>

                      {invoicesExpanded && (
                        <div className="rounded-lg border border-blue-700/20 bg-slate-900/40 p-2 space-y-2">
                          {invoicesLoading && (
                            <p className="text-xs text-gray-400">
                              {tCommon('common.loading')}
                            </p>
                          )}

                          {!invoicesLoading && invoicesError && (
                            <p className="text-xs text-red-300">
                              {tBilling('accountBilling.loadInvoicesFailed')}
                            </p>
                          )}

                          {!invoicesLoading && !invoicesError && invoices?.length === 0 && (
                            <p className="text-xs text-gray-400">
                              {tBilling('accountBilling.noInvoicesYet')}
                            </p>
                          )}

                          {!invoicesLoading &&
                            !invoicesError &&
                            invoices &&
                            invoices.length > 0 && (
                              <ul className="space-y-2">
                                {invoices.map((invoice) => {
                                  const dateLabel = formatPeriodEnd(invoice.created_at);

                                  const invoicePlanLabel = invoice.plan_code
                                    ? getPlanIntervalLabel(
                                        invoice.plan_code,

                                        activeAudienceLocale,
                                      )
                                    : null;

                                  const statusLabel = (() => {
                                    if (!invoice.status) return invoice.status_formatted;

                                    const normalized = invoice.status.toLowerCase();

                                    if (normalized === 'paid') return tBilling('accountBilling.invoicePaid');
                                    if (normalized === 'refunded') return tBilling('accountBilling.invoiceRefunded');
                                    if (normalized === 'pending') return tBilling('accountBilling.invoicePending');
                                    if (normalized === 'failed') return tBilling('accountBilling.invoiceFailed');
                                    return invoice.status_formatted ?? invoice.status;
                                  })();

                                  return (
                                    <li
                                      key={invoice.id}

                                      className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs text-gray-300 border-b border-slate-700/50 pb-2 last:border-0 last:pb-0"
                                    >
                                      <div className="space-y-0.5">
                                        {dateLabel && <p className="text-gray-200">{dateLabel}</p>}

                                        {invoicePlanLabel && (
                                          <p className="text-gray-300">{invoicePlanLabel}</p>
                                        )}

                                        {invoice.total_formatted && (
                                          <p className="text-gray-300">{invoice.total_formatted}</p>
                                        )}

                                        {statusLabel && (
                                          <p className="text-gray-400">{statusLabel}</p>
                                        )}
                                      </div>

                                      {invoice.invoice_url && (
                                        <a
                                          href={invoice.invoice_url}

                                          target="_blank"

                                          rel="noopener noreferrer"

                                          className="text-blue-300 hover:text-blue-200 underline shrink-0"
                                        >
                                          {tBilling('accountBilling.receipt')}
                                        </a>
                                      )}
                                    </li>
                                  );
                                })}
                              </ul>
                            )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* 退会（アカウント削除） */}

              <div className="space-y-2 border-t border-slate-700 pt-4">
                <h3 className="text-lg font-semibold text-red-400">
                  {tAccount('account.deleteTitle')}
                </h3>

                <p className="text-xs text-gray-400">
                  {tAccount('account.deleteDescription')}
                </p>

                {!canWithdrawAccount && (
                  <p className="text-xs text-amber-400">
                    {hasActiveCoachingSubscription && !isPremiumMember
                      ? tAccount('account.deleteBlockedCoaching')
                      : isPremiumMember
                        ? tAccount('account.deleteBlockedPeriod')
                        : tAccount('account.deleteBlockedNotFree')}
                  </p>
                )}

                <div className="flex gap-2">
                  <button
                    className={`btn btn-sm ${canWithdrawAccount ? 'btn-danger' : 'btn-secondary'}`}

                    disabled={!canWithdrawAccount}

                    onClick={async () => {
                      if (
                        !confirm(
                          tAccount('account.deleteConfirm'),
                        )
                      )
                        return;

                      try {
                        const response = await fetch('/.netlify/functions/deleteAccount', {
                          method: 'POST',

                          headers: {
                            'Content-Type': 'application/json',

                            Authorization: (() => {
                              try {
                                return `Bearer ${useAuthStore.getState().session?.access_token || ''}`;
                              } catch {
                                return '';
                              }
                            })(),
                          },
                        });

                        if (response.ok) {
                          // 退会成功時は即座にログアウトしてから退会完了ページへリダイレクト

                          // サーバー側でセッションは無効化されているが、クライアント側のストアもクリアする

                          await logout();

                          window.location.href = '/withdrawal-complete';
                        } else {
                          const err = await response.json().catch(() => ({
                            error: tAccount('account.deleteFailed'),
                          }));

                          const errorMessage = err.details
                            ? `${err.error}: ${err.details}`
                            : err.error;

                          alert(
                            errorMessage ||
                              (tAccount('account.deleteFailed')),
                          );
                        }
                      } catch (e) {
                        alert(
                          tAccount('account.deleteError'),
                        );
                      }
                    }}

                    title={
                      !canWithdrawAccount
                        ? hasActiveCoachingSubscription && !isPremiumMember
                          ? tAccount('account.deleteBlockedCoachingShort')
                          : isPremiumMember
                            ? tAccount('account.deleteBlockedPeriodShort')
                            : tAccount('account.deleteBlockedFreeOnly')
                        : ''
                    }
                  >
                    {tAccount('account.deleteButton')}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-center text-sm">
              {tAccount('profile.fetchFailed')}
            </p>
          )}
        </div>

        <div className="mt-8 w-full max-w-md space-y-3">
          <a
            href="/contact"

            className="btn btn-sm btn-outline w-full block text-center"
          >
            {tAccount('account.contactUs')}
          </a>

          <button
            className="btn btn-sm btn-outline w-full"

            onClick={async () => {
              await logout();

              window.location.href = '/';
            }}
          >
            {tCommon('common.logout')}
          </button>
        </div>
      </div>

      <PlanChangeConfirmModal
        open={planChangeTarget !== null}
        locale={activeAudienceLocale}

        target="monthly"

        periodEndLabel={periodEndLabel}

        isEnglishCopy={isEnglishCopy}

        billingCurrency={billingCurrency}

        provider={billingPayload?.provider ?? null}

        loading={billingActionLoading === 'change_monthly'}

        onClose={() => setPlanChangeTarget(null)}

        onConfirm={() => void confirmPlanChange()}
      />

      <CancelSubscriptionConfirmModal
        open={showCancelConfirm}
        locale={activeAudienceLocale}

        periodEndLabel={periodEndLabel}

        pendingPlanCode={pendingPlanCode}

        hasBundledCoaching={hasBundledCoaching}

        isEnglishCopy={isEnglishCopy}

        loading={billingActionLoading === 'cancel'}

        onClose={() => setShowCancelConfirm(false)}

        onConfirm={() => void handleConfirmCancelSubscription()}
      />

      <CancelSubscriptionConfirmModal
        open={showCoachingCancelConfirm}
        locale={activeAudienceLocale}

        periodEndLabel={formatPeriodEnd(
          billingPayload?.coaching_subscription?.pending_cancel_effective_at ??
            billingPayload?.coaching_subscription?.current_period_ends_at ??
            null,
        )}

        pendingPlanCode={null}

        productKind="coaching"

        isEnglishCopy={isEnglishCopy}

        loading={billingActionLoading === 'coaching_cancel'}

        onClose={() => setShowCoachingCancelConfirm(false)}

        onConfirm={() => void handleConfirmCancelCoachingSubscription()}
      />
    </div>
  );
};

export default AccountPage;
